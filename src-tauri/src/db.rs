//! SQLite storage.
//!
//! Metadata lives in `gb_tables` / `gb_columns`. Every user table is backed by
//! a real SQLite table `data_<table_id>` with one untyped column `c_<column_id>`
//! per field, so sorting, filtering and search run as plain SQL.

use rusqlite::types::{Value as SqlValue, ValueRef};
use rusqlite::{Connection, OptionalExtension, params, params_from_iter};
use serde_json::Map;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::convert;
use crate::error::{Error, Result};
use crate::models::*;
use crate::query::{self, col_name, data_table};

const SCHEMA_V1: &str = "
CREATE TABLE gb_tables (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    icon       TEXT,
    position   REAL NOT NULL,
    view       TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
);
CREATE TABLE gb_columns (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    table_id INTEGER NOT NULL REFERENCES gb_tables(id) ON DELETE CASCADE,
    name     TEXT NOT NULL,
    kind     TEXT NOT NULL,
    position REAL NOT NULL,
    width    INTEGER NOT NULL DEFAULT 200,
    options  TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX gb_columns_table ON gb_columns(table_id, position);
";

/// The "note" column kind was renamed to "description". Only the name changed;
/// cell values are stored the same way.
const MIGRATE_V2: &str = "UPDATE gb_columns SET kind = 'description' WHERE kind = 'note';";

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    configure(&mut conn)?;
    Ok(conn)
}

#[cfg(test)]
pub fn open_in_memory() -> Result<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&mut conn)?;
    Ok(conn)
}

fn configure(conn: &mut Connection) -> Result<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;",
    )?;
    let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version < 1 {
        let tx = conn.transaction()?;
        tx.execute_batch(SCHEMA_V1)?;
        tx.pragma_update(None, "user_version", 1)?;
        tx.commit()?;
        // Fresh database: give the user something to look at.
        create_default_table(conn, "Getting started")?;
    }
    if version < 2 {
        let tx = conn.transaction()?;
        tx.execute_batch(MIGRATE_V2)?;
        tx.pragma_update(None, "user_version", 2)?;
        tx.commit()?;
    }
    Ok(())
}

// ---------------------------------------------------------------- tables

fn parse_view(s: &str) -> ViewQuery {
    serde_json::from_str(s).unwrap_or_default()
}

pub fn list_tables(conn: &Connection) -> Result<Vec<TableMeta>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, icon, view, created_at FROM gb_tables ORDER BY position, id",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(TableMeta {
            id: r.get(0)?,
            name: r.get(1)?,
            icon: r.get(2)?,
            view: parse_view(&r.get::<_, String>(3)?),
            created_at: r.get(4)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn get_table(conn: &Connection, id: i64) -> Result<TableMeta> {
    conn.query_row(
        "SELECT id, name, icon, view, created_at FROM gb_tables WHERE id = ?",
        [id],
        |r| {
            Ok(TableMeta {
                id: r.get(0)?,
                name: r.get(1)?,
                icon: r.get(2)?,
                view: parse_view(&r.get::<_, String>(3)?),
                created_at: r.get(4)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| Error::msg(format!("table {id} not found")))
}

fn insert_table(conn: &Connection, name: &str) -> Result<i64> {
    let pos: f64 = conn.query_row(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM gb_tables",
        [],
        |r| r.get(0),
    )?;
    conn.execute(
        "INSERT INTO gb_tables (name, position, created_at) VALUES (?, ?, ?)",
        params![name, pos, now_ms()],
    )?;
    let id = conn.last_insert_rowid();
    let t = data_table(id);
    conn.execute_batch(&format!(
        "CREATE TABLE {t} (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            position   REAL NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX {t}_position ON {t}(position);"
    ))?;
    Ok(id)
}

fn status_options() -> Vec<SelectOption> {
    [("Not started", "gray"), ("In progress", "blue"), ("Done", "green")]
        .into_iter()
        .map(|(name, color)| SelectOption {
            id: convert::gen_id(),
            name: name.into(),
            color: color.into(),
        })
        .collect()
}

pub fn create_default_table(conn: &mut Connection, name: &str) -> Result<TableMeta> {
    let tx = conn.transaction()?;
    let id = insert_table(&tx, name)?;
    insert_column(&tx, id, "Name", ColumnKind::Text, 280, &[], None)?;
    insert_column(&tx, id, "Status", ColumnKind::Select, 170, &status_options(), None)?;
    insert_column(&tx, id, "Tags", ColumnKind::MultiSelect, 220, &[], None)?;
    for _ in 0..3 {
        insert_row_at(&tx, id, None)?;
    }
    tx.commit()?;
    get_table(conn, id)
}

pub fn rename_table(conn: &Connection, id: i64, name: &str) -> Result<()> {
    conn.execute("UPDATE gb_tables SET name = ? WHERE id = ?", params![name, id])?;
    Ok(())
}

pub fn save_view(conn: &Connection, id: i64, view: &ViewQuery) -> Result<()> {
    // Search is transient and isn't persisted with the view.
    let stored = ViewQuery { search: String::new(), ..view.clone() };
    conn.execute(
        "UPDATE gb_tables SET view = ? WHERE id = ?",
        params![serde_json::to_string(&stored)?, id],
    )?;
    Ok(())
}

pub fn delete_table(conn: &mut Connection, id: i64) -> Result<()> {
    let tx = conn.transaction()?;
    tx.execute_batch(&format!("DROP TABLE IF EXISTS {}", data_table(id)))?;
    tx.execute("DELETE FROM gb_columns WHERE table_id = ?", [id])?;
    tx.execute("DELETE FROM gb_tables WHERE id = ?", [id])?;
    tx.commit()?;
    Ok(())
}

// ---------------------------------------------------------------- columns

fn map_column(r: &rusqlite::Row<'_>) -> rusqlite::Result<Column> {
    let kind: String = r.get(3)?;
    let options: String = r.get(6)?;
    Ok(Column {
        id: r.get(0)?,
        table_id: r.get(1)?,
        name: r.get(2)?,
        kind: ColumnKind::parse(&kind).unwrap_or(ColumnKind::Text),
        position: r.get(4)?,
        width: r.get(5)?,
        options: serde_json::from_str(&options).unwrap_or_default(),
    })
}

const COLUMN_FIELDS: &str = "id, table_id, name, kind, position, width, options";

pub fn list_columns(conn: &Connection, table_id: i64) -> Result<Vec<Column>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLUMN_FIELDS} FROM gb_columns WHERE table_id = ? ORDER BY position, id"
    ))?;
    let rows = stmt.query_map([table_id], map_column)?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn get_column(conn: &Connection, id: i64) -> Result<Column> {
    conn.query_row(
        &format!("SELECT {COLUMN_FIELDS} FROM gb_columns WHERE id = ?"),
        [id],
        map_column,
    )
    .optional()?
    .ok_or_else(|| Error::msg(format!("column {id} not found")))
}

fn insert_column(
    conn: &Connection,
    table_id: i64,
    name: &str,
    kind: ColumnKind,
    width: i64,
    options: &[SelectOption],
    position: Option<f64>,
) -> Result<i64> {
    let pos = match position {
        Some(p) => p,
        None => conn.query_row(
            "SELECT COALESCE(MAX(position), 0) + 1 FROM gb_columns WHERE table_id = ?",
            [table_id],
            |r| r.get(0),
        )?,
    };
    conn.execute(
        "INSERT INTO gb_columns (table_id, name, kind, position, width, options)
         VALUES (?, ?, ?, ?, ?, ?)",
        params![table_id, name, kind.as_str(), pos, width, serde_json::to_string(options)?],
    )?;
    let id = conn.last_insert_rowid();
    // No declared type: values are stored exactly as bound (see convert.rs).
    conn.execute_batch(&format!(
        "ALTER TABLE {} ADD COLUMN {}",
        data_table(table_id),
        col_name(id)
    ))?;
    Ok(id)
}

fn renumber_columns(conn: &Connection, ids: &[i64]) -> Result<()> {
    let mut stmt = conn.prepare("UPDATE gb_columns SET position = ? WHERE id = ?")?;
    for (i, id) in ids.iter().enumerate() {
        stmt.execute(params![(i + 1) as f64, id])?;
    }
    Ok(())
}

/// Creates a column; `index` is the visual position to insert at (appends when `None`).
pub fn create_column(
    conn: &mut Connection,
    table_id: i64,
    name: &str,
    kind: ColumnKind,
    index: Option<usize>,
) -> Result<Column> {
    let tx = conn.transaction()?;
    let id = insert_column(&tx, table_id, name, kind, kind.default_width(), &[], None)?;
    if let Some(index) = index {
        let mut ids: Vec<i64> = list_columns(&tx, table_id)?
            .into_iter()
            .map(|c| c.id)
            .filter(|c| *c != id)
            .collect();
        ids.insert(index.min(ids.len()), id);
        renumber_columns(&tx, &ids)?;
    }
    tx.commit()?;
    get_column(conn, id)
}

pub fn update_column(conn: &Connection, id: i64, patch: &ColumnPatch) -> Result<Column> {
    if let Some(name) = &patch.name {
        conn.execute("UPDATE gb_columns SET name = ? WHERE id = ?", params![name, id])?;
    }
    if let Some(width) = patch.width {
        conn.execute(
            "UPDATE gb_columns SET width = ? WHERE id = ?",
            params![width.clamp(60, 1200), id],
        )?;
    }
    if let Some(options) = &patch.options {
        let before = get_column(conn, id)?;
        conn.execute(
            "UPDATE gb_columns SET options = ? WHERE id = ?",
            params![serde_json::to_string(options)?, id],
        )?;
        let removed = before.options.iter().any(|o| !options.iter().any(|n| n.id == o.id));
        if removed {
            clear_removed_options(conn, &before, options)?;
        }
    }
    get_column(conn, id)
}

/// Drops references to deleted options from a select / multi-select column.
fn clear_removed_options(conn: &Connection, col: &Column, keep: &[SelectOption]) -> Result<()> {
    let t = data_table(col.table_id);
    let c = col_name(col.id);
    let ids = serde_json::to_string(&keep.iter().map(|o| &o.id).collect::<Vec<_>>())?;
    match col.kind {
        ColumnKind::Select => {
            conn.execute(
                &format!(
                    "UPDATE {t} SET {c} = NULL
                     WHERE {c} IS NOT NULL AND {c} NOT IN (SELECT value FROM json_each(?1))"
                ),
                [&ids],
            )?;
        }
        ColumnKind::MultiSelect => {
            conn.execute(
                &format!(
                    "UPDATE {t} SET {c} = (
                        SELECT CASE WHEN COUNT(*) = 0 THEN NULL ELSE json_group_array(j.value) END
                        FROM json_each({t}.{c}) j
                        WHERE j.value IN (SELECT value FROM json_each(?1))
                     )
                     WHERE {c} IS NOT NULL AND json_valid({c})"
                ),
                [&ids],
            )?;
        }
        _ => {}
    }
    Ok(())
}

pub fn move_column(conn: &mut Connection, id: i64, index: usize) -> Result<Vec<Column>> {
    let col = get_column(conn, id)?;
    let tx = conn.transaction()?;
    let mut ids: Vec<i64> = list_columns(&tx, col.table_id)?
        .into_iter()
        .map(|c| c.id)
        .filter(|c| *c != id)
        .collect();
    ids.insert(index.min(ids.len()), id);
    renumber_columns(&tx, &ids)?;
    tx.commit()?;
    list_columns(conn, col.table_id)
}

pub fn delete_column(conn: &mut Connection, id: i64) -> Result<()> {
    let col = get_column(conn, id)?;
    let tx = conn.transaction()?;
    tx.execute_batch(&format!(
        "ALTER TABLE {} DROP COLUMN {}",
        data_table(col.table_id),
        col_name(id)
    ))?;
    tx.execute("DELETE FROM gb_columns WHERE id = ?", [id])?;
    tx.commit()?;
    Ok(())
}

pub fn change_column_kind(conn: &mut Connection, id: i64, kind: ColumnKind) -> Result<Column> {
    let col = get_column(conn, id)?;
    if col.kind == kind {
        return Ok(col);
    }
    let t = data_table(col.table_id);
    let c = col_name(id);
    let mut new_options = if col.kind.has_options() && kind.has_options() {
        col.options.clone()
    } else {
        Vec::new()
    };

    let tx = conn.transaction()?;
    let existing: Vec<(i64, SqlValue)> = {
        let mut stmt = tx.prepare(&format!("SELECT id, {c} FROM {t} WHERE {c} IS NOT NULL"))?;
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?
    };
    {
        let mut update = tx.prepare(&format!("UPDATE {t} SET {c} = ? WHERE id = ?"))?;
        for (row_id, value) in &existing {
            let converted = convert::convert_value(
                col.kind,
                kind,
                ValueRef::from(value),
                &col.options,
                &mut new_options,
            );
            update.execute(params![converted, row_id])?;
        }
    }
    tx.execute(
        "UPDATE gb_columns SET kind = ?, options = ? WHERE id = ?",
        params![kind.as_str(), serde_json::to_string(&new_options)?, id],
    )?;
    tx.commit()?;
    get_column(conn, id)
}

// ---------------------------------------------------------------- rows

fn select_list(cols: &[Column]) -> String {
    std::iter::once("id".to_string())
        .chain(cols.iter().map(|c| col_name(c.id)))
        .collect::<Vec<_>>()
        .join(", ")
}

fn map_row(cols: &[Column], r: &rusqlite::Row<'_>) -> rusqlite::Result<Row> {
    let mut cells = Map::new();
    for (i, col) in cols.iter().enumerate() {
        cells.insert(col.id.to_string(), convert::read_cell(col.kind, r.get_ref(i + 1)?));
    }
    Ok(Row { id: r.get(0)?, cells })
}

pub fn get_row(conn: &Connection, table_id: i64, row_id: i64) -> Result<Row> {
    let cols = list_columns(conn, table_id)?;
    conn.query_row(
        &format!("SELECT {} FROM {} WHERE id = ?", select_list(&cols), data_table(table_id)),
        [row_id],
        |r| map_row(&cols, r),
    )
    .optional()?
    .ok_or_else(|| Error::msg(format!("row {row_id} not found")))
}

pub fn query_rows(
    conn: &Connection,
    table_id: i64,
    view: &ViewQuery,
    offset: i64,
    limit: i64,
) -> Result<RowPage> {
    let cols = list_columns(conn, table_id)?;
    let t = data_table(table_id);
    let built = query::build(&cols, view);

    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM {t} {}", built.where_sql),
        params_from_iter(built.params.iter()),
        |r| r.get(0),
    )?;

    let sql = format!(
        "SELECT {} FROM {t} {} {} LIMIT ? OFFSET ?",
        select_list(&cols),
        built.where_sql,
        built.order_sql
    );
    let mut params = built.params;
    params.push(SqlValue::Integer(limit.clamp(1, 2000)));
    params.push(SqlValue::Integer(offset.max(0)));
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt
        .query_map(params_from_iter(params.iter()), |r| map_row(&cols, r))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(RowPage { rows, total })
}

/// Where a new row goes relative to an existing one.
#[derive(Debug, Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowAnchor {
    pub row_id: i64,
    pub above: bool,
}

fn renumber_rows(conn: &Connection, table_id: i64) -> Result<()> {
    let t = data_table(table_id);
    conn.execute_batch(&format!(
        "UPDATE {t} SET position = (
            SELECT rn FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY position, id) AS rn FROM {t}) x
            WHERE x.id = {t}.id
        )"
    ))?;
    Ok(())
}

fn position_for(conn: &Connection, table_id: i64, anchor: Option<RowAnchor>) -> Result<f64> {
    let t = data_table(table_id);
    let Some(anchor) = anchor else {
        return Ok(conn.query_row(
            &format!("SELECT COALESCE(MAX(position), 0) + 1 FROM {t}"),
            [],
            |r| r.get(0),
        )?);
    };
    for attempt in 0..2 {
        let p: f64 = conn
            .query_row(&format!("SELECT position FROM {t} WHERE id = ?"), [anchor.row_id], |r| {
                r.get(0)
            })
            .optional()?
            .ok_or_else(|| Error::msg("anchor row not found"))?;
        let neighbour: Option<f64> = if anchor.above {
            conn.query_row(&format!("SELECT MAX(position) FROM {t} WHERE position < ?"), [p], |r| {
                r.get(0)
            })?
        } else {
            conn.query_row(&format!("SELECT MIN(position) FROM {t} WHERE position > ?"), [p], |r| {
                r.get(0)
            })?
        };
        match neighbour {
            None => return Ok(if anchor.above { p - 1.0 } else { p + 1.0 }),
            Some(n) if (n - p).abs() > 1e-9 || attempt == 1 => return Ok((p + n) / 2.0),
            // Positions got too dense after many midpoint inserts: spread them out.
            Some(_) => renumber_rows(conn, table_id)?,
        }
    }
    unreachable!()
}

fn insert_row_at(conn: &Connection, table_id: i64, anchor: Option<RowAnchor>) -> Result<i64> {
    let pos = position_for(conn, table_id, anchor)?;
    let now = now_ms();
    conn.execute(
        &format!(
            "INSERT INTO {} (position, created_at, updated_at) VALUES (?, ?, ?)",
            data_table(table_id)
        ),
        params![pos, now, now],
    )?;
    Ok(conn.last_insert_rowid())
}

pub fn create_row(conn: &mut Connection, table_id: i64, anchor: Option<RowAnchor>) -> Result<Row> {
    let tx = conn.transaction()?;
    let id = insert_row_at(&tx, table_id, anchor)?;
    tx.commit()?;
    get_row(conn, table_id, id)
}

pub fn duplicate_row(conn: &mut Connection, table_id: i64, row_id: i64) -> Result<Row> {
    let cols = list_columns(conn, table_id)?;
    let t = data_table(table_id);
    let tx = conn.transaction()?;
    let pos = position_for(&tx, table_id, Some(RowAnchor { row_id, above: false }))?;
    let names: String = cols.iter().map(|c| format!(", {}", col_name(c.id))).collect();
    let now = now_ms();
    tx.execute(
        &format!(
            "INSERT INTO {t} (position, created_at, updated_at{names})
             SELECT ?, ?, ?{names} FROM {t} WHERE id = ?"
        ),
        params![pos, now, now, row_id],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    get_row(conn, table_id, id)
}

pub fn delete_rows(conn: &mut Connection, table_id: i64, row_ids: &[i64]) -> Result<()> {
    let tx = conn.transaction()?;
    {
        let mut stmt = tx.prepare(&format!("DELETE FROM {} WHERE id = ?", data_table(table_id)))?;
        for id in row_ids {
            stmt.execute([id])?;
        }
    }
    tx.commit()?;
    Ok(())
}

pub fn update_cells(conn: &mut Connection, table_id: i64, updates: &[CellUpdate]) -> Result<()> {
    let cols = list_columns(conn, table_id)?;
    let t = data_table(table_id);
    let now = now_ms();
    let tx = conn.transaction()?;
    for u in updates {
        let col = cols
            .iter()
            .find(|c| c.id == u.column_id)
            .ok_or_else(|| Error::msg(format!("column {} not found", u.column_id)))?;
        // Image cells may only hold files from their own table's folder.
        let value = match (&col.kind, &u.value) {
            (ColumnKind::File, serde_json::Value::Array(items)) => serde_json::Value::Array(
                items
                    .iter()
                    .filter(|x| {
                        serde_json::from_value::<Attachment>((*x).clone())
                            .is_ok_and(|a| crate::attachments::belongs_to(table_id, &a))
                    })
                    .cloned()
                    .collect(),
            ),
            _ => u.value.clone(),
        };
        tx.execute(
            &format!("UPDATE {t} SET {} = ?, updated_at = ? WHERE id = ?", col_name(col.id)),
            params![convert::write_cell(col.kind, &value), now, u.row_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// Writes pasted text into cells, coercing it to each column's kind. Unknown
/// select options are created. Returns the table's (possibly updated) columns.
pub fn paste_text(conn: &mut Connection, table_id: i64, updates: &[TextUpdate]) -> Result<Vec<Column>> {
    let mut cols = list_columns(conn, table_id)?;
    let original: Vec<usize> = cols.iter().map(|c| c.options.len()).collect();
    let t = data_table(table_id);
    let now = now_ms();
    let tx = conn.transaction()?;
    for u in updates {
        let Some(col) = cols.iter_mut().find(|c| c.id == u.column_id) else {
            continue;
        };
        // Pasted text can't become attachments; leave file cells alone.
        if col.kind == ColumnKind::File {
            continue;
        }
        let value = convert::from_text(col.kind, &u.text, &mut col.options);
        tx.execute(
            &format!("UPDATE {t} SET {} = ?, updated_at = ? WHERE id = ?", col_name(col.id)),
            params![value, now, u.row_id],
        )?;
    }
    for (col, before) in cols.iter().zip(original) {
        if col.options.len() != before {
            tx.execute(
                "UPDATE gb_columns SET options = ? WHERE id = ?",
                params![serde_json::to_string(&col.options)?, col.id],
            )?;
        }
    }
    tx.commit()?;
    list_columns(conn, table_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn setup() -> (Connection, i64, Vec<Column>) {
        let mut conn = open_in_memory().unwrap();
        let t = list_tables(&conn).unwrap()[0].id;
        let cols = list_columns(&conn, t).unwrap();
        // Default table has 3 rows; add a number column.
        let num = create_column(&mut conn, t, "Score", ColumnKind::Number, None).unwrap();
        let mut cols = cols;
        cols.push(num);
        (conn, t, cols)
    }

    fn all_rows(conn: &Connection, t: i64, view: &ViewQuery) -> RowPage {
        query_rows(conn, t, view, 0, 100).unwrap()
    }

    #[test]
    fn fresh_db_has_getting_started_table() {
        let conn = open_in_memory().unwrap();
        let tables = list_tables(&conn).unwrap();
        assert_eq!(tables.len(), 1);
        assert_eq!(all_rows(&conn, tables[0].id, &ViewQuery::default()).total, 3);
    }

    #[test]
    fn note_columns_become_description_columns() {
        let (mut conn, t, _) = setup();
        let col = create_column(&mut conn, t, "Note", ColumnKind::Description, None).unwrap();
        let row = all_rows(&conn, t, &ViewQuery::default()).rows[0].id;
        let text = json!("line 1\n\nline 2");
        update_cells(&mut conn, t, &[CellUpdate { row_id: row, column_id: col.id, value: text.clone() }]).unwrap();

        // Put the database back the way version 1 saved it.
        conn.execute("UPDATE gb_columns SET kind = 'note', width = 333 WHERE id = ?", [col.id]).unwrap();
        conn.pragma_update(None, "user_version", 1).unwrap();
        assert_eq!(get_column(&conn, col.id).unwrap().kind, ColumnKind::Description);

        // Reopening migrates once, and is harmless to repeat.
        for _ in 0..2 {
            configure(&mut conn).unwrap();
            let kind: String =
                conn.query_row("SELECT kind FROM gb_columns WHERE id = ?", [col.id], |r| r.get(0)).unwrap();
            assert_eq!(kind, "description");
            let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
            assert_eq!(version, 2);
        }
        // The user's column name, width and text are untouched.
        let after = get_column(&conn, col.id).unwrap();
        assert_eq!((after.name.as_str(), after.width), ("Note", 333));
        assert_eq!(get_row(&conn, t, row).unwrap().cells[&col.id.to_string()], text);
        assert_eq!(list_tables(&conn).unwrap().len(), 1);

        assert_eq!(serde_json::to_value(ColumnKind::Description).unwrap(), json!("description"));
        assert_eq!(serde_json::from_value::<ColumnKind>(json!("note")).unwrap(), ColumnKind::Description);
    }

    #[test]
    fn update_filter_sort_search() {
        let (mut conn, t, cols) = setup();
        let (name, status, score) = (&cols[0], &cols[1], &cols[3]);
        let rows = all_rows(&conn, t, &ViewQuery::default()).rows;
        let done = status.options.iter().find(|o| o.name == "Done").unwrap().id.clone();
        let updates: Vec<CellUpdate> = rows
            .iter()
            .zip([("banana", 3.0), ("Apple", 10.0), ("cherry", 1.5)])
            .flat_map(|(r, (n, s))| {
                [
                    CellUpdate { row_id: r.id, column_id: name.id, value: json!(n) },
                    CellUpdate { row_id: r.id, column_id: score.id, value: json!(s) },
                ]
            })
            .chain([CellUpdate { row_id: rows[2].id, column_id: status.id, value: json!(done) }])
            .collect();
        update_cells(&mut conn, t, &updates).unwrap();

        let by_name = ViewQuery { sorts: vec![Sort { column_id: name.id, desc: false }], ..Default::default() };
        let names: Vec<_> = all_rows(&conn, t, &by_name).rows.iter().map(|r| r.cells[&name.id.to_string()].clone()).collect();
        assert_eq!(names, vec![json!("Apple"), json!("banana"), json!("cherry")]);

        let gt = ViewQuery {
            filters: vec![Filter { id: String::new(), column_id: score.id, op: "gt".into(), value: json!(2) }],
            ..Default::default()
        };
        assert_eq!(all_rows(&conn, t, &gt).total, 2);

        let is_done = ViewQuery {
            filters: vec![Filter { id: String::new(), column_id: status.id, op: "eq".into(), value: json!(done) }],
            ..Default::default()
        };
        assert_eq!(all_rows(&conn, t, &is_done).total, 1);

        let search = ViewQuery { search: "an".into(), ..Default::default() };
        assert_eq!(all_rows(&conn, t, &search).total, 1);
        let search_option = ViewQuery { search: "don".into(), ..Default::default() };
        assert_eq!(all_rows(&conn, t, &search_option).total, 1);
    }

    #[test]
    fn insert_above_below_and_duplicate() {
        let (mut conn, t, cols) = setup();
        let rows = all_rows(&conn, t, &ViewQuery::default()).rows;
        let above = create_row(&mut conn, t, Some(RowAnchor { row_id: rows[0].id, above: true })).unwrap();
        let below = create_row(&mut conn, t, Some(RowAnchor { row_id: rows[0].id, above: false })).unwrap();
        update_cells(&mut conn, t, &[CellUpdate { row_id: below.id, column_id: cols[0].id, value: json!("x") }]).unwrap();
        let dup = duplicate_row(&mut conn, t, below.id).unwrap();
        assert_eq!(dup.cells[&cols[0].id.to_string()], json!("x"));
        let ids: Vec<i64> = all_rows(&conn, t, &ViewQuery::default()).rows.iter().map(|r| r.id).collect();
        assert_eq!(ids, vec![above.id, rows[0].id, below.id, dup.id, rows[1].id, rows[2].id]);
        delete_rows(&mut conn, t, &[above.id, dup.id]).unwrap();
        assert_eq!(all_rows(&conn, t, &ViewQuery::default()).total, 4);
    }

    #[test]
    fn change_kind_and_paste() {
        let (mut conn, t, cols) = setup();
        let name = &cols[0];
        let rows = all_rows(&conn, t, &ViewQuery::default()).rows;
        paste_text(
            &mut conn,
            t,
            &[
                TextUpdate { row_id: rows[0].id, column_id: name.id, text: "red, blue".into() },
                TextUpdate { row_id: rows[1].id, column_id: name.id, text: "blue".into() },
            ],
        )
        .unwrap();
        let col = change_column_kind(&mut conn, name.id, ColumnKind::MultiSelect).unwrap();
        // "red, blue" and "blue" -> options red, blue.
        assert_eq!(col.options.iter().map(|o| o.name.as_str()).collect::<Vec<_>>(), vec!["red", "blue"]);
        let row = get_row(&conn, t, rows[0].id).unwrap();
        assert_eq!(row.cells[&name.id.to_string()].as_array().unwrap().len(), 2);

        let col = change_column_kind(&mut conn, name.id, ColumnKind::Text).unwrap();
        assert!(col.options.is_empty());
        let row = get_row(&conn, t, rows[0].id).unwrap();
        assert_eq!(row.cells[&name.id.to_string()], json!("red, blue"));

        // Pasting into text flattens line breaks; description keeps them.
        paste_text(&mut conn, t, &[TextUpdate { row_id: rows[1].id, column_id: name.id, text: "line 1\nline 2".into() }])
            .unwrap();
        let col = change_column_kind(&mut conn, name.id, ColumnKind::Description).unwrap();
        assert_eq!(col.kind, ColumnKind::Description);
        let search = ViewQuery { search: "line 2".into(), ..Default::default() };
        assert_eq!(all_rows(&conn, t, &search).total, 1);
        let row = get_row(&conn, t, rows[1].id).unwrap();
        assert_eq!(row.cells[&name.id.to_string()], json!("line 1 line 2"));
        paste_text(&mut conn, t, &[TextUpdate { row_id: rows[1].id, column_id: name.id, text: "line 1\r\n\n  line 2".into() }])
            .unwrap();
        let row = get_row(&conn, t, rows[1].id).unwrap();
        assert_eq!(row.cells[&name.id.to_string()], json!("line 1\r\n\n  line 2"));
        change_column_kind(&mut conn, name.id, ColumnKind::Text).unwrap();
        let row = get_row(&conn, t, rows[1].id).unwrap();
        assert_eq!(row.cells[&name.id.to_string()], json!("line 1 line 2"));

        delete_column(&mut conn, name.id).unwrap();
        assert_eq!(list_columns(&conn, t).unwrap().len(), cols.len() - 1);
    }

    #[test]
    fn removing_options_clears_cells() {
        let (mut conn, t, cols) = setup();
        let (status, tags) = (&cols[1], &cols[2]);
        let rows = all_rows(&conn, t, &ViewQuery::default()).rows;
        let cols = paste_text(
            &mut conn,
            t,
            &[
                TextUpdate { row_id: rows[0].id, column_id: tags.id, text: "a, b, c".into() },
                TextUpdate { row_id: rows[1].id, column_id: tags.id, text: "b".into() },
                TextUpdate { row_id: rows[0].id, column_id: status.id, text: "Done".into() },
            ],
        )
        .unwrap();
        let tag_opts = cols[2].options.clone();
        let b = tag_opts.iter().find(|o| o.name == "b").unwrap().clone();
        let keep: Vec<_> = tag_opts.iter().filter(|o| o.name != "b").cloned().collect();
        update_column(&conn, tags.id, &ColumnPatch { options: Some(keep.clone()), ..Default::default() }).unwrap();
        let ids = |r: i64| get_row(&conn, t, r).unwrap().cells[&tags.id.to_string()].clone();
        assert_eq!(ids(rows[0].id), json!([keep[0].id, keep[1].id]));
        assert_eq!(ids(rows[1].id), json!([]));
        assert!(!keep.contains(&b));

        let others: Vec<_> = cols[1].options.iter().filter(|o| o.name != "Done").cloned().collect();
        update_column(&conn, status.id, &ColumnPatch { options: Some(others), ..Default::default() }).unwrap();
        assert_eq!(get_row(&conn, t, rows[0].id).unwrap().cells[&status.id.to_string()], json!(null));
    }

    #[test]
    fn file_columns_query_by_name() {
        let (mut conn, t, _) = setup();
        let files = create_column(&mut conn, t, "Files", ColumnKind::File, None).unwrap();
        let rows = all_rows(&conn, t, &ViewQuery::default()).rows;
        let att = |name: &str| {
            json!({ "id": name, "name": name, "mime": "text/plain", "size": 1, "path": format!("attachments/{name}/{name}") })
        };
        update_cells(
            &mut conn,
            t,
            &[
                CellUpdate { row_id: rows[0].id, column_id: files.id, value: json!([att("Budget.xlsx")]) },
                CellUpdate { row_id: rows[1].id, column_id: files.id, value: json!([att("a.png"), att("b.mp4")]) },
                // Malformed entries are dropped rather than stored.
                CellUpdate { row_id: rows[2].id, column_id: files.id, value: json!([{ "name": "bad" }]) },
            ],
        )
        .unwrap();
        assert_eq!(get_row(&conn, t, rows[2].id).unwrap().cells[&files.id.to_string()], json!([]));

        let search = |s: &str| all_rows(&conn, t, &ViewQuery { search: s.into(), ..Default::default() }).total;
        assert_eq!(search("budget"), 1);
        // Only names are searched, not paths or mime types.
        assert_eq!(search("attachments"), 0);
        assert_eq!(search("text/plain"), 0);

        let filter = |op: &str, value: Value| {
            let f = Filter { id: String::new(), column_id: files.id, op: op.into(), value };
            all_rows(&conn, t, &ViewQuery { filters: vec![f], ..Default::default() }).total
        };
        assert_eq!(filter("contains", json!(".mp4")), 1);
        assert_eq!(filter("not_contains", json!(".mp4")), 2);
        assert_eq!(filter("is_empty", Value::Null), 1);
        assert_eq!(filter("is_not_empty", Value::Null), 2);

        let by_count = ViewQuery { sorts: vec![Sort { column_id: files.id, desc: true }], ..Default::default() };
        let ids: Vec<i64> = all_rows(&conn, t, &by_count).rows.iter().map(|r| r.id).collect();
        assert_eq!(ids, vec![rows[1].id, rows[0].id, rows[2].id]);

        // Pasting text into a file cell leaves it untouched.
        paste_text(&mut conn, t, &[TextUpdate { row_id: rows[0].id, column_id: files.id, text: "x".into() }]).unwrap();
        assert_eq!(get_row(&conn, t, rows[0].id).unwrap().cells[&files.id.to_string()], json!([att("Budget.xlsx")]));
    }

    #[test]
    fn move_columns() {
        let (mut conn, _, cols) = setup();
        let moved = move_column(&mut conn, cols[3].id, 0).unwrap();
        assert_eq!(moved[0].id, cols[3].id);
        assert_eq!(moved[1].id, cols[0].id);
    }
}
