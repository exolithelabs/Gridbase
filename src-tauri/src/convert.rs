//! Conversions between SQLite storage values, JSON cell values and plain text.
//!
//! Storage per kind (data columns are declared without a type, so SQLite
//! stores exactly what we bind):
//! - text / url / date / select: TEXT (select stores the option id)
//! - number: REAL
//! - checkbox: INTEGER 0/1
//! - multi_select: TEXT holding a JSON array of option ids
//! - file: TEXT holding a JSON array of `Attachment` metadata
//!
//! Empty values are always stored as NULL.

use rusqlite::types::{Value as SqlValue, ValueRef};
use serde_json::{Value, json};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::models::{Attachment, ColumnKind, SelectOption};

pub const OPTION_COLORS: [&str; 9] = [
    "gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red",
];

pub fn gen_id() -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0);
    let n = nanos
        .wrapping_mul(6364136223846793005)
        .wrapping_add(COUNTER.fetch_add(1, Ordering::Relaxed).wrapping_mul(1442695040888963407));
    let mut x = n ^ (n >> 29);
    let alphabet = b"0123456789abcdefghijklmnopqrstuvwxyz";
    let mut out = String::with_capacity(8);
    for _ in 0..8 {
        out.push(alphabet[(x % 36) as usize] as char);
        x /= 36;
    }
    out
}

pub fn format_number(f: f64) -> String {
    if f.fract() == 0.0 && f.abs() < 1e15 {
        format!("{}", f as i64)
    } else {
        format!("{f}")
    }
}

pub fn parse_number(s: &str) -> Option<f64> {
    let cleaned: String = s.trim().chars().filter(|c| *c != ',' && *c != '_').collect();
    cleaned.parse::<f64>().ok().filter(|f| f.is_finite())
}

pub fn truthy(s: &str) -> bool {
    matches!(
        s.trim().to_lowercase().as_str(),
        "true" | "yes" | "y" | "1" | "x" | "on" | "checked" | "done" | "✓" | "✔"
    )
}

/// Accepts `YYYY-MM-DD` or `YYYY/MM/DD` (optionally followed by a time) and
/// returns the normalized `YYYY-MM-DD`.
pub fn parse_date(s: &str) -> Option<String> {
    let s = s.trim();
    if s.len() < 8 {
        return None;
    }
    let head: String = s.chars().take(10).collect();
    let parts: Vec<&str> = head.split(['-', '/']).collect();
    if parts.len() != 3 {
        return None;
    }
    let y: i32 = parts[0].parse().ok()?;
    let m: u32 = parts[1].parse().ok()?;
    let d: u32 = parts[2].parse().ok()?;
    if !(1..=9999).contains(&y) || !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    Some(format!("{y:04}-{m:02}-{d:02}"))
}

fn ref_text(v: ValueRef<'_>) -> Option<String> {
    match v {
        ValueRef::Null | ValueRef::Blob(_) => None,
        ValueRef::Integer(i) => Some(i.to_string()),
        ValueRef::Real(f) => Some(format_number(f)),
        ValueRef::Text(t) => Some(String::from_utf8_lossy(t).into_owned()),
    }
}

/// Storage value -> JSON value sent to the frontend.
pub fn read_cell(kind: ColumnKind, v: ValueRef<'_>) -> Value {
    match kind {
        ColumnKind::Number => match v {
            ValueRef::Integer(i) => json!(i),
            ValueRef::Real(f) => json!(f),
            ValueRef::Text(t) => parse_number(&String::from_utf8_lossy(t))
                .map(|f| json!(f))
                .unwrap_or(Value::Null),
            _ => Value::Null,
        },
        ColumnKind::Checkbox => Value::Bool(match v {
            ValueRef::Integer(i) => i != 0,
            ValueRef::Real(f) => f != 0.0,
            ValueRef::Text(t) => truthy(&String::from_utf8_lossy(t)),
            _ => false,
        }),
        ColumnKind::MultiSelect => match v {
            ValueRef::Text(t) => serde_json::from_slice::<Vec<String>>(t)
                .map(|ids| json!(ids))
                .unwrap_or_else(|_| json!([])),
            _ => json!([]),
        },
        ColumnKind::File => json!(read_attachments(v)),
        _ => ref_text(v).map(Value::String).unwrap_or(Value::Null),
    }
}

pub fn read_attachments(v: ValueRef<'_>) -> Vec<Attachment> {
    match v {
        ValueRef::Text(t) => serde_json::from_slice(t).unwrap_or_default(),
        _ => Vec::new(),
    }
}

pub fn write_attachments(files: &[Attachment]) -> SqlValue {
    if files.is_empty() {
        SqlValue::Null
    } else {
        SqlValue::Text(serde_json::to_string(files).unwrap_or_default())
    }
}

fn json_truthy(v: &Value) -> bool {
    match v {
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0),
        Value::String(s) => truthy(s),
        _ => false,
    }
}

/// JSON value from the frontend -> storage value.
pub fn write_cell(kind: ColumnKind, v: &Value) -> SqlValue {
    match kind {
        ColumnKind::Number => match v {
            Value::Number(n) => n.as_f64().map(SqlValue::Real).unwrap_or(SqlValue::Null),
            Value::String(s) => parse_number(s).map(SqlValue::Real).unwrap_or(SqlValue::Null),
            Value::Bool(b) => SqlValue::Real(if *b { 1.0 } else { 0.0 }),
            _ => SqlValue::Null,
        },
        ColumnKind::Checkbox => SqlValue::Integer(json_truthy(v) as i64),
        ColumnKind::MultiSelect => match v {
            Value::Array(items) => {
                let ids: Vec<&str> = items.iter().filter_map(|x| x.as_str()).collect();
                if ids.is_empty() {
                    SqlValue::Null
                } else {
                    SqlValue::Text(serde_json::to_string(&ids).unwrap_or_default())
                }
            }
            _ => SqlValue::Null,
        },
        // Only metadata the app produced is accepted; malformed entries are dropped.
        ColumnKind::File => match v {
            Value::Array(items) => write_attachments(
                &items
                    .iter()
                    .filter_map(|x| serde_json::from_value::<Attachment>(x.clone()).ok())
                    .collect::<Vec<_>>(),
            ),
            _ => SqlValue::Null,
        },
        _ => match v {
            Value::String(s) if s.is_empty() => SqlValue::Null,
            Value::String(s) => SqlValue::Text(s.clone()),
            Value::Number(n) => SqlValue::Text(n.to_string()),
            Value::Bool(b) => SqlValue::Text(b.to_string()),
            _ => SqlValue::Null,
        },
    }
}

fn option_name<'a>(options: &'a [SelectOption], id: &str) -> Option<&'a str> {
    options.iter().find(|o| o.id == id).map(|o| o.name.as_str())
}

/// Storage value -> human readable text (used for type conversion).
pub fn to_text(kind: ColumnKind, v: ValueRef<'_>, options: &[SelectOption]) -> String {
    match kind {
        ColumnKind::Checkbox => {
            if json_truthy(&read_cell(kind, v)) {
                "Yes".into()
            } else {
                String::new()
            }
        }
        ColumnKind::Select => ref_text(v)
            .and_then(|id| option_name(options, &id).map(str::to_string))
            .unwrap_or_default(),
        ColumnKind::MultiSelect => match read_cell(kind, v) {
            Value::Array(ids) => ids
                .iter()
                .filter_map(|id| id.as_str().and_then(|id| option_name(options, id)))
                .collect::<Vec<_>>()
                .join(", "),
            _ => String::new(),
        },
        ColumnKind::File => read_attachments(v)
            .iter()
            .map(|a| a.name.as_str())
            .collect::<Vec<_>>()
            .join(", "),
        _ => ref_text(v).unwrap_or_default(),
    }
}

/// Returns the id of the option named `name` (case-insensitive), creating it
/// if it doesn't exist yet.
pub fn find_or_create_option(options: &mut Vec<SelectOption>, name: &str) -> String {
    if let Some(o) = options.iter().find(|o| o.name.eq_ignore_ascii_case(name)) {
        return o.id.clone();
    }
    let opt = SelectOption {
        id: gen_id(),
        name: name.to_string(),
        color: OPTION_COLORS[options.len() % OPTION_COLORS.len()].to_string(),
    };
    let id = opt.id.clone();
    options.push(opt);
    id
}

/// Joins the lines of `text` with single spaces, dropping blank lines.
fn single_line(text: &str) -> String {
    if !text.contains(['\n', '\r']) {
        return text.to_string();
    }
    text.lines().map(str::trim).filter(|l| !l.is_empty()).collect::<Vec<_>>().join(" ")
}

/// Plain text (pasted, or produced by `to_text`) -> storage value. Select
/// kinds create missing options in `options`.
pub fn from_text(kind: ColumnKind, text: &str, options: &mut Vec<SelectOption>) -> SqlValue {
    let t = text.trim();
    match kind {
        ColumnKind::Description => {
            if t.is_empty() {
                SqlValue::Null
            } else {
                SqlValue::Text(text.to_string())
            }
        }
        // Text and URL are single-line; line breaks collapse to one space.
        ColumnKind::Text | ColumnKind::Url => {
            if t.is_empty() {
                SqlValue::Null
            } else {
                SqlValue::Text(single_line(text))
            }
        }
        ColumnKind::Number => parse_number(t).map(SqlValue::Real).unwrap_or(SqlValue::Null),
        ColumnKind::Checkbox => SqlValue::Integer(truthy(t) as i64),
        ColumnKind::Date => parse_date(t).map(SqlValue::Text).unwrap_or(SqlValue::Null),
        ColumnKind::Select => {
            if t.is_empty() {
                SqlValue::Null
            } else {
                SqlValue::Text(find_or_create_option(options, t))
            }
        }
        ColumnKind::MultiSelect => {
            let mut ids: Vec<String> = Vec::new();
            for name in t.split(',').map(str::trim).filter(|s| !s.is_empty()) {
                let id = find_or_create_option(options, name);
                if !ids.contains(&id) {
                    ids.push(id);
                }
            }
            if ids.is_empty() {
                SqlValue::Null
            } else {
                SqlValue::Text(serde_json::to_string(&ids).unwrap_or_default())
            }
        }
        // Text can't become a file; attachments are only added by importing.
        ColumnKind::File => SqlValue::Null,
    }
}

/// Converts a stored value when a column changes kind.
pub fn convert_value(
    from: ColumnKind,
    to: ColumnKind,
    v: ValueRef<'_>,
    from_options: &[SelectOption],
    to_options: &mut Vec<SelectOption>,
) -> SqlValue {
    use ColumnKind::*;
    match (from, to) {
        (Checkbox, Number) => SqlValue::Real(if json_truthy(&read_cell(from, v)) { 1.0 } else { 0.0 }),
        (Number, Checkbox) => SqlValue::Integer(json_truthy(&read_cell(from, v)) as i64),
        // Select <-> multi-select keep option ids, so no name round trip.
        (Select, MultiSelect) => match ref_text(v) {
            Some(id) => SqlValue::Text(serde_json::to_string(&[id]).unwrap_or_default()),
            None => SqlValue::Null,
        },
        (MultiSelect, Select) => match read_cell(from, v) {
            Value::Array(ids) => ids
                .first()
                .and_then(|id| id.as_str())
                .map(|id| SqlValue::Text(id.to_string()))
                .unwrap_or(SqlValue::Null),
            _ => SqlValue::Null,
        },
        _ => from_text(to, &to_text(from, v, from_options), to_options),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(parse_date("2026-3-7").as_deref(), Some("2026-03-07"));
        assert_eq!(parse_date("2026/12/01 10:00").as_deref(), Some("2026-12-01"));
        assert_eq!(parse_date("hello"), None);
        assert_eq!(parse_date("2026-13-01"), None);
    }

    #[test]
    fn numbers() {
        assert_eq!(parse_number(" 1,234.5 "), Some(1234.5));
        assert_eq!(parse_number("abc"), None);
        assert_eq!(format_number(3.0), "3");
        assert_eq!(format_number(3.25), "3.25");
    }

    #[test]
    fn multi_select_from_text_creates_options() {
        let mut opts = vec![];
        let v = from_text(ColumnKind::MultiSelect, "a, b, A", &mut opts);
        assert_eq!(opts.len(), 2);
        match v {
            SqlValue::Text(t) => assert_eq!(t, serde_json::to_string(&[&opts[0].id, &opts[1].id]).unwrap()),
            other => panic!("unexpected {other:?}"),
        }
    }
}
