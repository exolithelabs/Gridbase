//! Translates a `ViewQuery` (filters, search, sorts) into SQL fragments.
//!
//! Column identifiers are only ever produced from integer ids read out of
//! `gb_columns`, and user-provided values are always bound as parameters, so
//! the generated SQL is injection-safe.

use rusqlite::types::Value as SqlValue;
use serde_json::Value;

use crate::models::{Column, ColumnKind, ViewQuery};

pub fn col_name(id: i64) -> String {
    format!("c_{id}")
}

pub fn data_table(table_id: i64) -> String {
    format!("data_{table_id}")
}

/// Matches a file column whose attachments include a filename LIKE `?`.
fn file_name_like(c: &str) -> String {
    format!("EXISTS (SELECT 1 FROM json_each({c}) WHERE json_extract(value, '$.name') LIKE ? ESCAPE '\\')")
}

pub struct BuiltQuery {
    /// Either empty or starts with `WHERE`.
    pub where_sql: String,
    pub order_sql: String,
    pub params: Vec<SqlValue>,
}

fn like_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_")
}

fn sql_literal(s: &str) -> String {
    format!("'{}'", s.replace('\'', "''"))
}

fn value_text(v: &Value) -> Option<String> {
    match v {
        Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn value_number(v: &Value) -> Option<f64> {
    match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => crate::convert::parse_number(s),
        _ => None,
    }
}

pub fn build(cols: &[Column], view: &ViewQuery) -> BuiltQuery {
    let mut conds: Vec<String> = Vec::new();
    let mut params: Vec<SqlValue> = Vec::new();

    for f in &view.filters {
        let Some(col) = cols.iter().find(|c| c.id == f.column_id) else {
            continue;
        };
        let c = col_name(col.id);
        let empty = match col.kind {
            ColumnKind::Checkbox => format!("COALESCE({c}, 0) = 0"),
            _ => format!("({c} IS NULL OR {c} = '' OR {c} = '[]')"),
        };
        match f.op.as_str() {
            "is_empty" => conds.push(empty),
            "is_not_empty" => conds.push(format!("NOT {empty}")),
            "checked" => conds.push(format!("COALESCE({c}, 0) <> 0")),
            "unchecked" => conds.push(format!("COALESCE({c}, 0) = 0")),
            "contains" | "not_contains" => {
                let Some(v) = value_text(&f.value) else { continue };
                let pattern = if col.kind == ColumnKind::MultiSelect {
                    format!("%\"{}\"%", like_escape(&v))
                } else {
                    format!("%{}%", like_escape(&v))
                };
                params.push(SqlValue::Text(pattern));
                if col.kind == ColumnKind::File {
                    let m = file_name_like(&c);
                    conds.push(if f.op == "contains" {
                        format!("({c} IS NOT NULL AND {m})")
                    } else {
                        format!("({c} IS NULL OR NOT {m})")
                    });
                    continue;
                }
                conds.push(if f.op == "contains" {
                    format!("{c} LIKE ? ESCAPE '\\'")
                } else {
                    format!("({c} IS NULL OR {c} NOT LIKE ? ESCAPE '\\')")
                });
            }
            "eq" | "neq" => {
                let param = if col.kind == ColumnKind::Number {
                    match value_number(&f.value) {
                        Some(n) => SqlValue::Real(n),
                        None => continue,
                    }
                } else {
                    match value_text(&f.value) {
                        Some(s) => SqlValue::Text(s),
                        None => continue,
                    }
                };
                params.push(param);
                let collate = if matches!(col.kind, ColumnKind::Text | ColumnKind::Description | ColumnKind::Url) {
                    " COLLATE NOCASE"
                } else {
                    ""
                };
                conds.push(if f.op == "eq" {
                    format!("{c} = ?{collate}")
                } else {
                    format!("({c} IS NULL OR {c} <> ?{collate})")
                });
            }
            "gt" | "gte" | "lt" | "lte" => {
                let sym = match f.op.as_str() {
                    "gt" => ">",
                    "gte" => ">=",
                    "lt" => "<",
                    _ => "<=",
                };
                let param = if col.kind == ColumnKind::Number {
                    match value_number(&f.value) {
                        Some(n) => SqlValue::Real(n),
                        None => continue,
                    }
                } else {
                    match value_text(&f.value) {
                        Some(s) => SqlValue::Text(s),
                        None => continue,
                    }
                };
                params.push(param);
                conds.push(format!("({c} IS NOT NULL AND {c} {sym} ?)"));
            }
            _ => {}
        }
    }

    let search = view.search.trim();
    if !search.is_empty() {
        let needle = search.to_lowercase();
        let pattern = format!("%{}%", like_escape(search));
        let mut ors: Vec<String> = Vec::new();
        for col in cols {
            let c = col_name(col.id);
            match col.kind {
                ColumnKind::Text | ColumnKind::Description | ColumnKind::Url | ColumnKind::Date | ColumnKind::Number => {
                    ors.push(format!("{c} LIKE ? ESCAPE '\\'"));
                    params.push(SqlValue::Text(pattern.clone()));
                }
                ColumnKind::Select | ColumnKind::MultiSelect => {
                    for opt in col.options.iter().filter(|o| o.name.to_lowercase().contains(&needle)) {
                        if col.kind == ColumnKind::Select {
                            ors.push(format!("{c} = ?"));
                            params.push(SqlValue::Text(opt.id.clone()));
                        } else {
                            ors.push(format!("{c} LIKE ? ESCAPE '\\'"));
                            params.push(SqlValue::Text(format!("%\"{}\"%", like_escape(&opt.id))));
                        }
                    }
                }
                ColumnKind::File => {
                    ors.push(format!("({c} IS NOT NULL AND {})", file_name_like(&c)));
                    params.push(SqlValue::Text(pattern.clone()));
                }
                ColumnKind::Checkbox => {}
            }
        }
        conds.push(if ors.is_empty() { "0".into() } else { format!("({})", ors.join(" OR ")) });
    }

    let mut order: Vec<String> = Vec::new();
    for s in &view.sorts {
        let Some(col) = cols.iter().find(|c| c.id == s.column_id) else {
            continue;
        };
        let c = col_name(col.id);
        let dir = if s.desc { "DESC" } else { "ASC" };
        // Empty values always sort last regardless of direction.
        let nulls_last = format!("({c} IS NULL OR {c} = '') ASC");
        match col.kind {
            ColumnKind::Checkbox => order.push(format!("COALESCE({c}, 0) {dir}")),
            // Files sort by how many are attached.
            ColumnKind::File => order.push(format!("COALESCE(json_array_length({c}), 0) {dir}")),
            ColumnKind::Select if !col.options.is_empty() => {
                // Select columns sort by option order, like Notion.
                let whens: Vec<String> = col
                    .options
                    .iter()
                    .enumerate()
                    .map(|(i, o)| format!("WHEN {} THEN {i}", sql_literal(&o.id)))
                    .collect();
                order.push(nulls_last);
                order.push(format!("CASE {c} {} ELSE {} END {dir}", whens.join(" "), col.options.len()));
            }
            ColumnKind::Text | ColumnKind::Description | ColumnKind::Url => {
                order.push(nulls_last);
                order.push(format!("{c} COLLATE NOCASE {dir}"));
            }
            _ => {
                order.push(nulls_last);
                order.push(format!("{c} {dir}"));
            }
        }
    }
    order.push("position ASC".into());
    order.push("id ASC".into());

    BuiltQuery {
        where_sql: if conds.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", conds.join(" AND "))
        },
        order_sql: format!("ORDER BY {}", order.join(", ")),
        params,
    }
}
