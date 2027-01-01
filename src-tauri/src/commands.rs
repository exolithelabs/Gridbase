//! Tauri command handlers: thin wrappers around `db`.
//!
//! Commands are `async` so Tauri runs them off the main thread; the
//! connection itself is serialized behind a mutex.

use rusqlite::Connection;
use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use tauri::State;

use crate::attachments;
use crate::descriptions;
use crate::db::{self, RowAnchor};
use crate::error::{Error, Result};
use crate::models::*;

pub struct AppDb {
    pub conn: Mutex<Connection>,
    /// Directory holding the database; attachment paths are relative to it.
    pub root: PathBuf,
}

impl AppDb {
    fn conn(&self) -> Result<MutexGuard<'_, Connection>> {
        self.conn.lock().map_err(|_| Error::msg("database lock poisoned"))
    }

    /// Deletes attachment folders that a just-committed change stopped using.
    /// The change itself has succeeded at this point, so failures are only
    /// logged; the startup cleanup will catch anything left behind.
    fn delete_dropped_files(&self, conn: &Connection, candidates: HashSet<String>) {
        match attachments::delete_unreferenced(conn, &self.root, candidates) {
            Ok(0) => {}
            Ok(n) => log::info!("deleted {n} unused attachment folder(s)"),
            Err(e) => log::warn!("couldn't delete unused attachment files: {e}"),
        }
    }

    /// Brings description files in step with a just-committed change. Like
    /// `delete_dropped_files`, failures are only logged: the startup check
    /// (`descriptions::reconcile`) repairs the files.
    fn sync_descriptions<T>(&self, what: &str, result: Result<T>) {
        if let Err(e) = result {
            log::warn!("couldn't update description files ({what}): {e}");
        }
    }
}

/// The distinct rows and columns of a set of cells (files are only rewritten
/// where their text changed, so syncing the whole rectangle is cheap).
fn touched_cells(cells: impl Iterator<Item = (i64, i64)>) -> (Vec<i64>, Vec<i64>) {
    let (mut rows, mut cols): (Vec<i64>, Vec<i64>) = cells.unzip();
    rows.sort_unstable();
    rows.dedup();
    cols.sort_unstable();
    cols.dedup();
    (rows, cols)
}

#[tauri::command]
pub async fn list_tables(db: State<'_, AppDb>) -> Result<Vec<TableMeta>> {
    db::list_tables(&*db.conn()?)
}

#[tauri::command]
pub async fn create_table(db: State<'_, AppDb>, name: String) -> Result<TableMeta> {
    db::create_default_table(&mut *db.conn()?, &name)
}

#[tauri::command]
pub async fn rename_table(db: State<'_, AppDb>, table_id: i64, name: String) -> Result<()> {
    db::rename_table(&*db.conn()?, table_id, &name)
}

#[tauri::command]
pub async fn save_view(db: State<'_, AppDb>, table_id: i64, view: ViewQuery) -> Result<()> {
    db::save_view(&*db.conn()?, table_id, &view)
}

#[tauri::command]
pub async fn delete_table(db: State<'_, AppDb>, table_id: i64) -> Result<()> {
    let mut conn = db.conn()?;
    let files = attachments::file_columns(&conn, table_id, None)?;
    let dropped = attachments::ids_in_cells(&conn, table_id, &files, None)?;
    db::delete_table(&mut conn, table_id)?;
    // The table's own folder goes as a whole; `dropped` covers legacy files.
    if let Err(e) = attachments::delete_table_dir(&db.root, table_id) {
        log::warn!("couldn't delete the table's image folder: {e}");
    }
    db.sync_descriptions("delete table", descriptions::remove_table(&db.root, table_id));
    db.delete_dropped_files(&conn, dropped);
    Ok(())
}

#[tauri::command]
pub async fn list_columns(db: State<'_, AppDb>, table_id: i64) -> Result<Vec<Column>> {
    db::list_columns(&*db.conn()?, table_id)
}

#[tauri::command]
pub async fn create_column(
    db: State<'_, AppDb>,
    table_id: i64,
    name: String,
    kind: ColumnKind,
    index: Option<usize>,
) -> Result<Column> {
    db::create_column(&mut *db.conn()?, table_id, &name, kind, index)
}

#[tauri::command]
pub async fn update_column(db: State<'_, AppDb>, column_id: i64, patch: ColumnPatch) -> Result<Column> {
    db::update_column(&*db.conn()?, column_id, &patch)
}

#[tauri::command]
pub async fn change_column_kind(db: State<'_, AppDb>, column_id: i64, kind: ColumnKind) -> Result<Column> {
    let mut conn = db.conn()?;
    let col = db::get_column(&conn, column_id)?;
    // Converting away from files keeps only the names, so the files go.
    let dropped = if col.kind == ColumnKind::File && kind != ColumnKind::File {
        attachments::ids_in_cells(&conn, col.table_id, &[column_id], None)?
    } else {
        HashSet::new()
    };
    let out = db::change_column_kind(&mut conn, column_id, kind)?;
    db.delete_dropped_files(&conn, dropped);
    if col.kind == ColumnKind::Description && kind != ColumnKind::Description {
        db.sync_descriptions("convert column", descriptions::remove_column(&db.root, col.table_id, column_id));
    } else if kind == ColumnKind::Description {
        db.sync_descriptions(
            "convert column",
            descriptions::sync_cells(&conn, &db.root, col.table_id, None, Some(&[column_id])),
        );
    }
    Ok(out)
}

#[tauri::command]
pub async fn move_column(db: State<'_, AppDb>, column_id: i64, index: usize) -> Result<Vec<Column>> {
    db::move_column(&mut *db.conn()?, column_id, index)
}

#[tauri::command]
pub async fn delete_column(db: State<'_, AppDb>, column_id: i64) -> Result<()> {
    let mut conn = db.conn()?;
    let col = db::get_column(&conn, column_id)?;
    let dropped = if col.kind == ColumnKind::File {
        attachments::ids_in_cells(&conn, col.table_id, &[column_id], None)?
    } else {
        HashSet::new()
    };
    db::delete_column(&mut conn, column_id)?;
    db.delete_dropped_files(&conn, dropped);
    if col.kind == ColumnKind::Description {
        db.sync_descriptions("delete column", descriptions::remove_column(&db.root, col.table_id, column_id));
    }
    Ok(())
}

#[tauri::command]
pub async fn query_rows(
    db: State<'_, AppDb>,
    table_id: i64,
    view: ViewQuery,
    offset: i64,
    limit: i64,
) -> Result<RowPage> {
    db::query_rows(&*db.conn()?, table_id, &view, offset, limit)
}

#[tauri::command]
pub async fn create_row(db: State<'_, AppDb>, table_id: i64, anchor: Option<RowAnchor>) -> Result<Row> {
    db::create_row(&mut *db.conn()?, table_id, anchor)
}

#[tauri::command]
pub async fn duplicate_row(db: State<'_, AppDb>, table_id: i64, row_id: i64) -> Result<Row> {
    let mut conn = db.conn()?;
    let row = db::duplicate_row(&mut conn, table_id, row_id)?;
    db.sync_descriptions("duplicate row", descriptions::sync_cells(&conn, &db.root, table_id, Some(&[row.id]), None));
    Ok(row)
}

#[tauri::command]
pub async fn delete_rows(db: State<'_, AppDb>, table_id: i64, row_ids: Vec<i64>) -> Result<()> {
    let mut conn = db.conn()?;
    let files = attachments::file_columns(&conn, table_id, None)?;
    let dropped = attachments::ids_in_cells(&conn, table_id, &files, Some(&row_ids))?;
    db::delete_rows(&mut conn, table_id, &row_ids)?;
    db.delete_dropped_files(&conn, dropped);
    db.sync_descriptions("delete rows", descriptions::remove_rows(&db.root, table_id, &row_ids));
    Ok(())
}

#[tauri::command]
pub async fn update_cells(db: State<'_, AppDb>, table_id: i64, updates: Vec<CellUpdate>) -> Result<()> {
    let mut conn = db.conn()?;
    // Files currently in the file cells being overwritten (removed or cleared).
    let touched: Vec<i64> = updates.iter().map(|u| u.column_id).collect();
    let files = attachments::file_columns(&conn, table_id, Some(&touched))?;
    let mut dropped = HashSet::new();
    for u in updates.iter().filter(|u| files.contains(&u.column_id)) {
        dropped.extend(attachments::ids_in_cells(&conn, table_id, &[u.column_id], Some(&[u.row_id]))?);
    }
    db::update_cells(&mut conn, table_id, &updates)?;
    db.delete_dropped_files(&conn, dropped);
    let (rows, cols) = touched_cells(updates.iter().map(|u| (u.row_id, u.column_id)));
    db.sync_descriptions("edit", descriptions::sync_cells(&conn, &db.root, table_id, Some(&rows), Some(&cols)));
    Ok(())
}

#[tauri::command]
pub async fn paste_text(db: State<'_, AppDb>, table_id: i64, updates: Vec<TextUpdate>) -> Result<Vec<Column>> {
    let mut conn = db.conn()?;
    let columns = db::paste_text(&mut conn, table_id, &updates)?;
    let (rows, cols) = touched_cells(updates.iter().map(|u| (u.row_id, u.column_id)));
    db.sync_descriptions("paste", descriptions::sync_cells(&conn, &db.root, table_id, Some(&rows), Some(&cols)));
    Ok(columns)
}

// ---------------------------------------------------------------- attachments

/// Absolute directory that attachment paths are relative to.
#[tauri::command]
pub async fn attachments_root(db: State<'_, AppDb>) -> Result<String> {
    Ok(db.root.to_string_lossy().into_owned())
}

/// Copies an image into the table's attachments folder and makes it the cell's
/// attachment (other files are refused), deleting the file it replaces (unless another cell uses it).
#[tauri::command]
pub async fn import_attachment(
    db: State<'_, AppDb>,
    table_id: i64,
    row_id: i64,
    column_id: i64,
    path: String,
) -> Result<Attachment> {
    let root = db.root.clone();
    let source = PathBuf::from(path);
    // Copying and thumbnailing can take a while: do it without the DB lock.
    let file = tauri::async_runtime::spawn_blocking(move || attachments::import(&root, table_id, &[source]))
        .await
        .map_err(|e| Error::msg(e.to_string()))??
        .pop()
        .ok_or_else(|| Error::msg("nothing was imported"))?;
    let conn = db.conn()?;
    match attachments::set_cell_file(&conn, table_id, row_id, column_id, &file) {
        Ok(replaced) => {
            db.delete_dropped_files(&conn, replaced);
            Ok(file)
        }
        Err(e) => {
            // Don't leave the copy behind.
            if let Some(key) = attachments::folder_key(&file) {
                db.delete_dropped_files(&conn, HashSet::from([key.to_string()]));
            }
            Err(e)
        }
    }
}

/// Opens an attachment with the system's default app.
#[tauri::command]
pub async fn open_attachment(db: State<'_, AppDb>, path: String) -> Result<()> {
    let file = attachments::resolve(&db.root, &path)?;
    if !file.exists() {
        return Err(Error::msg("the file is missing from the attachments folder"));
    }
    tauri_plugin_opener::open_path(&file, None::<&str>).map_err(|e| Error::msg(e.to_string()))
}
