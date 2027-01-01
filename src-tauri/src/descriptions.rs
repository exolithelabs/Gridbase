//! Description cells as Markdown files.
//!
//! Every non-empty description is also a file of its own, in its table's own
//! folder: `<db dir>/descriptions/t<table id>/r<row id>_c<column id>.md`.
//! The database keeps the same text in the cell, so sort, filter and search
//! still run as SQL; after each committed change the files are brought in
//! step with it (`sync_cells`, `remove_*`). Empty descriptions have no file.
//!
//! At startup `reconcile` checks every table: a file edited outside the app
//! (newer than its row and different from the cell) is read into the cell,
//! missing or out-of-date files are written, and files of rows, columns or
//! tables that no longer exist are removed.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::Connection;
use rusqlite::types::ValueRef;

use crate::db;
use crate::error::Result;
use crate::models::ColumnKind;
use crate::query::{col_name, data_table};

pub const DIR: &str = "descriptions";

/// The folder of a table's description files.
pub fn table_path(root: &Path, table_id: i64) -> PathBuf {
    root.join(DIR).join(format!("t{table_id}"))
}

fn file_name(row_id: i64, column_id: i64) -> String {
    format!("r{row_id}_c{column_id}.md")
}

/// "r12_c3.md" -> (12, 3).
fn parse_name(name: &str) -> Option<(i64, i64)> {
    let (row, col) = name.strip_prefix('r')?.strip_suffix(".md")?.split_once("_c")?;
    Some((row.parse().ok()?, col.parse().ok()?))
}

/// The text a cell holds, or None when it's empty (no file).
fn cell_text(v: ValueRef<'_>) -> Option<String> {
    let text = match v {
        ValueRef::Text(t) => String::from_utf8_lossy(t).into_owned(),
        ValueRef::Integer(i) => i.to_string(),
        ValueRef::Real(f) => f.to_string(),
        _ => return None,
    };
    (!text.trim().is_empty()).then_some(text)
}

/// Writes `text` unless the file already holds it, through a temporary file
/// so a crash never leaves half a description.
fn write_file(path: &Path, text: &str) -> Result<()> {
    if fs::read_to_string(path).is_ok_and(|old| old == text) {
        return Ok(());
    }
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("md.tmp");
    fs::write(&tmp, text)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

fn remove_file(path: &Path) -> Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

fn description_columns(conn: &Connection, table_id: i64, among: Option<&[i64]>) -> Result<Vec<i64>> {
    Ok(db::list_columns(conn, table_id)?
        .into_iter()
        .filter(|c| c.kind == ColumnKind::Description && among.is_none_or(|ids| ids.contains(&c.id)))
        .map(|c| c.id)
        .collect())
}

/// Brings the files of the given cells in step with the database: a file for
/// each non-empty description, none for empty ones. `rows` / `columns` = None
/// means all of them; columns that aren't descriptions are skipped.
pub fn sync_cells(
    conn: &Connection,
    root: &Path,
    table_id: i64,
    rows: Option<&[i64]>,
    columns: Option<&[i64]>,
) -> Result<usize> {
    let cols = description_columns(conn, table_id, columns)?;
    if cols.is_empty() {
        return Ok(0);
    }
    let dir = table_path(root, table_id);
    let names: String = cols.iter().map(|c| format!(", {}", col_name(*c))).collect();
    let sql = format!("SELECT id{names} FROM {}", data_table(table_id));
    let mut written = 0;
    let mut visit = |r: &rusqlite::Row<'_>| -> Result<()> {
        let row: i64 = r.get(0)?;
        for (i, col) in cols.iter().enumerate() {
            let path = dir.join(file_name(row, *col));
            match cell_text(r.get_ref(i + 1)?) {
                Some(text) => {
                    write_file(&path, &text)?;
                    written += 1;
                }
                None => remove_file(&path)?,
            }
        }
        Ok(())
    };
    match rows {
        Some(rows) => {
            let mut stmt = conn.prepare(&format!("{sql} WHERE id = ?"))?;
            for row in rows {
                let mut r = stmt.query([row])?;
                match r.next()? {
                    Some(r) => visit(r)?,
                    // The row is gone: so are its files.
                    None => {
                        for col in &cols {
                            remove_file(&dir.join(file_name(*row, *col)))?;
                        }
                    }
                }
            }
        }
        None => {
            let mut stmt = conn.prepare(&sql)?;
            let mut r = stmt.query([])?;
            while let Some(r) = r.next()? {
                visit(r)?;
            }
        }
    }
    Ok(written)
}

/// Removes the description files of a table that match `pred(row, column)`.
fn remove_matching(root: &Path, table_id: i64, pred: impl Fn(i64, i64) -> bool) -> Result<usize> {
    let Ok(entries) = fs::read_dir(table_path(root, table_id)) else {
        return Ok(0);
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if parse_name(&name).is_some_and(|(r, c)| pred(r, c)) {
            remove_file(&entry.path())?;
            removed += 1;
        }
    }
    Ok(removed)
}

/// Removes the description files of deleted rows.
pub fn remove_rows(root: &Path, table_id: i64, rows: &[i64]) -> Result<usize> {
    let rows: HashSet<i64> = rows.iter().copied().collect();
    remove_matching(root, table_id, |r, _| rows.contains(&r))
}

/// Removes the description files of a column (deleted, or no longer a description).
pub fn remove_column(root: &Path, table_id: i64, column_id: i64) -> Result<usize> {
    remove_matching(root, table_id, |_, c| c == column_id)
}

/// Removes a deleted table's description folder.
pub fn remove_table(root: &Path, table_id: i64) -> Result<()> {
    let dir = table_path(root, table_id);
    if dir.is_dir() {
        fs::remove_dir_all(dir)?;
    }
    Ok(())
}

fn modified_ms(path: &Path) -> i64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as i64)
}

#[derive(Debug, Default, PartialEq)]
pub struct Reconciled {
    /// Files edited outside the app, read into their cells.
    pub imported: usize,
    /// Files written because they were missing or out of date.
    pub written: usize,
    /// Files and folders of rows, columns or tables that no longer exist.
    pub removed: usize,
}

/// Checks every table's description files against the database (see the
/// module notes). Run at startup, before the window shows.
pub fn reconcile(conn: &mut Connection, root: &Path) -> Result<Reconciled> {
    let mut out = Reconciled::default();
    let tables = db::list_tables(conn)?;
    for table in &tables {
        let dir = table_path(root, table.id);
        let mut files: HashMap<(i64, i64), PathBuf> = HashMap::new();
        if let Ok(entries) = fs::read_dir(&dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                match parse_name(&name) {
                    Some(key) => {
                        files.insert(key, entry.path());
                    }
                    // A temporary file left by a crash mid-write.
                    None if name.ends_with(".md.tmp") => {
                        let _ = fs::remove_file(entry.path());
                    }
                    None => {}
                }
            }
        }
        let cols = description_columns(conn, table.id, None)?;
        let t = data_table(table.id);
        let tx = conn.transaction()?;
        for col in &cols {
            let c = col_name(*col);
            let rows: Vec<(i64, Option<String>, i64)> = {
                let mut stmt = tx.prepare(&format!("SELECT id, {c}, updated_at FROM {t}"))?;
                let mut r = stmt.query([])?;
                let mut v = Vec::new();
                while let Some(r) = r.next()? {
                    v.push((r.get(0)?, cell_text(r.get_ref(1)?), r.get(2)?));
                }
                v
            };
            for (row, text, updated_at) in rows {
                let path = dir.join(file_name(row, *col));
                match files.remove(&(row, *col)) {
                    Some(path) => {
                        let on_disk = fs::read_to_string(&path).ok();
                        let on_disk = on_disk.filter(|s| !s.trim().is_empty());
                        if on_disk == text {
                            continue;
                        }
                        let mtime = modified_ms(&path);
                        if mtime > updated_at {
                            // Edited outside the app since the row last changed.
                            tx.execute(
                                &format!("UPDATE {t} SET {c} = ?, updated_at = ? WHERE id = ?"),
                                rusqlite::params![on_disk, mtime, row],
                            )?;
                            if on_disk.is_none() {
                                remove_file(&path)?;
                            }
                            out.imported += 1;
                        } else if let Some(text) = &text {
                            write_file(&path, text)?;
                            out.written += 1;
                        } else {
                            remove_file(&path)?;
                            out.removed += 1;
                        }
                    }
                    None => {
                        if let Some(text) = &text {
                            write_file(&path, text)?;
                            out.written += 1;
                        }
                    }
                }
            }
        }
        tx.commit()?;
        // What's left has no description cell any more.
        for path in files.into_values() {
            remove_file(&path)?;
            out.removed += 1;
        }
    }
    // Folders of deleted tables.
    let live: HashSet<String> = tables.iter().map(|t| format!("t{}", t.id)).collect();
    if let Ok(entries) = fs::read_dir(root.join(DIR)) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let is_table = name.len() > 1 && name.starts_with('t') && name[1..].bytes().all(|b| b.is_ascii_digit());
            if is_table && !live.contains(&name) && entry.path().is_dir() && fs::remove_dir_all(entry.path()).is_ok() {
                out.removed += 1;
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::convert::gen_id;
    use crate::models::{CellUpdate, TextUpdate};
    use serde_json::json;

    fn scratch() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("gridbase-test-desc-{}", gen_id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn read(root: &Path, t: i64, row: i64, col: i64) -> Option<String> {
        fs::read_to_string(table_path(root, t).join(file_name(row, col))).ok()
    }

    #[test]
    fn names_round_trip() {
        assert_eq!(parse_name(&file_name(12, 3)), Some((12, 3)));
        assert_eq!(parse_name("r1_c2.md.tmp"), None);
        assert_eq!(parse_name("notes.md"), None);
    }

    #[test]
    fn files_follow_cells_rows_columns_and_tables() {
        let root = scratch();
        let mut conn = db::open_in_memory().unwrap();
        let t = db::list_tables(&conn).unwrap()[0].id;
        let col = db::create_column(&mut conn, t, "Notes", ColumnKind::Description, None).unwrap().id;
        let rows: Vec<i64> = db::query_rows(&conn, t, &Default::default(), 0, 10).unwrap().rows.iter().map(|r| r.id).collect();

        // Writing a description writes its file; clearing it removes the file.
        let md = "# Plan\n\n- **one**\n- two\n";
        db::update_cells(&mut conn, t, &[CellUpdate { row_id: rows[0], column_id: col, value: json!(md) }]).unwrap();
        sync_cells(&conn, &root, t, Some(&rows[..1]), Some(&[col])).unwrap();
        assert_eq!(read(&root, t, rows[0], col).as_deref(), Some(md));
        db::update_cells(&mut conn, t, &[CellUpdate { row_id: rows[0], column_id: col, value: json!("  ") }]).unwrap();
        sync_cells(&conn, &root, t, Some(&rows[..1]), Some(&[col])).unwrap();
        assert_eq!(read(&root, t, rows[0], col), None);

        // Pasted text and duplicated rows get files of their own.
        db::paste_text(&mut conn, t, &[TextUpdate { row_id: rows[1], column_id: col, text: "pasted".into() }]).unwrap();
        sync_cells(&conn, &root, t, Some(&rows[1..2]), Some(&[col])).unwrap();
        let dup = db::duplicate_row(&mut conn, t, rows[1]).unwrap().id;
        sync_cells(&conn, &root, t, Some(&[dup]), None).unwrap();
        assert_eq!(read(&root, t, dup, col).as_deref(), Some("pasted"));

        // Deleting a row removes its file; so does a row missing when synced.
        db::delete_rows(&mut conn, t, &[dup]).unwrap();
        assert_eq!(remove_rows(&root, t, &[dup]).unwrap(), 1);
        assert_eq!(read(&root, t, dup, col), None);

        // Converting a text column to description writes its files; back removes them.
        let text_col = db::create_column(&mut conn, t, "Text", ColumnKind::Text, None).unwrap().id;
        db::update_cells(&mut conn, t, &[CellUpdate { row_id: rows[2], column_id: text_col, value: json!("hello") }]).unwrap();
        sync_cells(&conn, &root, t, None, Some(&[text_col])).unwrap();
        assert_eq!(read(&root, t, rows[2], text_col), None);
        db::change_column_kind(&mut conn, text_col, ColumnKind::Description).unwrap();
        sync_cells(&conn, &root, t, None, Some(&[text_col])).unwrap();
        assert_eq!(read(&root, t, rows[2], text_col).as_deref(), Some("hello"));
        db::change_column_kind(&mut conn, text_col, ColumnKind::Text).unwrap();
        assert_eq!(remove_column(&root, t, text_col).unwrap(), 1);
        assert_eq!(read(&root, t, rows[1], col).as_deref(), Some("pasted"));

        // Each table has its own folder; deleting a table removes it.
        let t2 = db::create_default_table(&mut conn, "Other").unwrap().id;
        let col2 = db::create_column(&mut conn, t2, "Notes", ColumnKind::Description, None).unwrap().id;
        let r2 = db::query_rows(&conn, t2, &Default::default(), 0, 1).unwrap().rows[0].id;
        db::update_cells(&mut conn, t2, &[CellUpdate { row_id: r2, column_id: col2, value: json!("other") }]).unwrap();
        sync_cells(&conn, &root, t2, None, None).unwrap();
        assert_eq!(read(&root, t2, r2, col2).as_deref(), Some("other"));
        assert_ne!(table_path(&root, t), table_path(&root, t2));
        db::delete_table(&mut conn, t2).unwrap();
        remove_table(&root, t2).unwrap();
        assert!(!table_path(&root, t2).exists());

        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn reconcile_writes_missing_reads_outside_edits_and_prunes() {
        let root = scratch();
        let mut conn = db::open_in_memory().unwrap();
        let t = db::list_tables(&conn).unwrap()[0].id;
        let col = db::create_column(&mut conn, t, "Notes", ColumnKind::Description, None).unwrap().id;
        let rows: Vec<i64> = db::query_rows(&conn, t, &Default::default(), 0, 10).unwrap().rows.iter().map(|r| r.id).collect();
        let updates: Vec<CellUpdate> = rows[..2]
            .iter()
            .map(|&r| CellUpdate { row_id: r, column_id: col, value: json!(format!("row {r}")) })
            .collect();
        db::update_cells(&mut conn, t, &updates).unwrap();

        // Descriptions from before files existed: all written.
        assert_eq!(reconcile(&mut conn, &root).unwrap(), Reconciled { imported: 0, written: 2, removed: 0 });
        assert_eq!(reconcile(&mut conn, &root).unwrap(), Reconciled::default());

        // A file edited outside the app (after its row last changed) is read in.
        conn.execute(&format!("UPDATE {} SET updated_at = 0", data_table(t)), []).unwrap();
        let path = table_path(&root, t).join(file_name(rows[0], col));
        fs::write(&path, "## Edited\n\noutside").unwrap();
        // A stale file (older than its row) is rewritten from the cell.
        conn.execute(&format!("UPDATE {} SET updated_at = ? WHERE id = ?", data_table(t)), rusqlite::params![i64::MAX, rows[1]]).unwrap();
        fs::write(table_path(&root, t).join(file_name(rows[1], col)), "stale").unwrap();
        // Leftovers: a file of a deleted row, a crash's temp file, a deleted table's folder.
        fs::write(table_path(&root, t).join(file_name(9999, col)), "gone").unwrap();
        fs::write(table_path(&root, t).join("r1_c1.md.tmp"), "half").unwrap();
        fs::create_dir_all(table_path(&root, 4242)).unwrap();

        let done = reconcile(&mut conn, &root).unwrap();
        assert_eq!(done, Reconciled { imported: 1, written: 1, removed: 2 });
        let cell = |row: i64| db::get_row(&conn, t, row).unwrap().cells[&col.to_string()].clone();
        assert_eq!(cell(rows[0]), json!("## Edited\n\noutside"));
        assert_eq!(read(&root, t, rows[1], col).as_deref(), Some(format!("row {}", rows[1]).as_str()));
        assert_eq!(read(&root, t, 9999, col), None);
        assert!(!table_path(&root, t).join("r1_c1.md.tmp").exists());
        assert!(!table_path(&root, 4242).exists());

        fs::remove_dir_all(root).ok();
    }
}
