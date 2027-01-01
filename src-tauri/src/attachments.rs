//! Images in `file` ("Image") cells.
//!
//! Only images the webview can display are accepted (`is_image`). Each table
//! keeps its images in its own folder, isolated from other tables: an import
//! is copied to `<db dir>/attachments/t<table id>/<id>/<original name>` (one
//! folder per file keeps the original name without collisions). Raster images
//! also get a small `.thumb.png` / `.thumb.jpg` next to them for the grid.
//! Cells store only the metadata (`Attachment`), with paths relative to the
//! database directory so the folder can be moved as a whole.
//!
//! A file's *folder key* is its folder below `attachments/`: `t<table>/<id>`,
//! or `<id>` for files stored before tables had their own folders
//! (`migrate_to_table_folders` moves those at startup).

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, SystemTime};

use rusqlite::Connection;

use crate::convert::{self, gen_id};
use crate::db;
use crate::error::{Error, Result};
use crate::models::{Attachment, ColumnKind};
use crate::query::{col_name, data_table};

pub const DIR: &str = "attachments";
const THUMB_SIZE: u32 = 192;
/// Larger images aren't worth decoding just for a thumbnail.
const THUMB_MAX_BYTES: u64 = 60 * 1024 * 1024;

/// Image types the webview can display; the only files a cell accepts.
const IMAGE_MIMES: &[&str] = &[
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/avif",
    "image/bmp",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
];

pub fn is_image(mime: &str) -> bool {
    IMAGE_MIMES.contains(&mime)
}

/// Keeps a filename readable and safe to use as a single path component.
fn sanitize_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|c| if c.is_control() || matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') { '_' } else { c })
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.').to_string();
    let base = if trimmed.is_empty() { "file".to_string() } else { trimmed };
    // Stay well under common filesystem limits (255 bytes).
    if base.len() <= 120 {
        return base;
    }
    let (stem, ext) = match base.rfind('.') {
        Some(i) if base.len() - i <= 16 => (&base[..i], &base[i..]),
        _ => (base.as_str(), ""),
    };
    let mut cut = 120 - ext.len();
    while !stem.is_char_boundary(cut) {
        cut -= 1;
    }
    format!("{}{ext}", &stem[..cut])
}

/// Folder name of a table's images, below `attachments/`.
pub fn table_dir(table_id: i64) -> String {
    format!("t{table_id}")
}

fn relative(table_id: i64, id: &str, file: &str) -> String {
    format!("{DIR}/{}/{id}/{file}", table_dir(table_id))
}

/// Whether `name` is a table folder name: `t<digits>`.
fn is_table_dir(name: &str) -> bool {
    name.len() > 1 && name.starts_with('t') && name[1..].bytes().all(|b| b.is_ascii_digit())
}

/// Whether `key` is a folder key: `t<digits>/<name>`, or a legacy `<name>`.
/// Anything else (`..`, deeper paths) is refused so it's never resolved.
fn valid_key(key: &str) -> bool {
    let plain = |p: &str| !p.is_empty() && p != "." && p != ".." && !p.contains(['/', '\\']);
    match key.split_once('/') {
        Some((table, id)) => is_table_dir(table) && plain(id),
        None => plain(key),
    }
}

/// Resolves a stored relative path, refusing anything that escapes `attachments/`.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf> {
    let rel_path = Path::new(rel);
    let mut parts = rel_path.components();
    let ok = matches!(parts.next(), Some(Component::Normal(first)) if first == DIR)
        && parts.all(|c| matches!(c, Component::Normal(_)));
    if !ok {
        return Err(Error::msg(format!("invalid attachment path: {rel}")));
    }
    Ok(root.join(rel_path))
}

fn make_thumb(src: &Path, dir: &Path, mime: &str, size: u64) -> Option<String> {
    if !mime.starts_with("image/") || size > THUMB_MAX_BYTES {
        return None;
    }
    let img = image::ImageReader::open(src).ok()?.with_guessed_format().ok()?.decode().ok()?;
    let thumb = img.thumbnail(THUMB_SIZE, THUMB_SIZE);
    let (name, format) = if thumb.color().has_alpha() {
        (".thumb.png", image::ImageFormat::Png)
    } else {
        (".thumb.jpg", image::ImageFormat::Jpeg)
    };
    let thumb = if format == image::ImageFormat::Jpeg {
        image::DynamicImage::ImageRgb8(thumb.to_rgb8())
    } else {
        thumb
    };
    thumb.save_with_format(dir.join(name), format).ok()?;
    Some(name.to_string())
}

/// Copies `sources` into `table_id`'s folder and returns their metadata.
/// On failure, files already copied by this call are removed again.
pub fn import(root: &Path, table_id: i64, sources: &[PathBuf]) -> Result<Vec<Attachment>> {
    let mut out: Vec<Attachment> = Vec::new();
    let mut created: Vec<PathBuf> = Vec::new();
    let result = (|| {
        for src in sources {
            let meta = fs::metadata(src)
                .map_err(|e| Error::msg(format!("can't read {}: {e}", src.display())))?;
            if !meta.is_file() {
                return Err(Error::msg(format!("{} is not a file", src.display())));
            }
            let name = sanitize_name(
                &src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
            );
            let mime = mime_guess::from_path(&name)
                .first_raw()
                .unwrap_or("application/octet-stream")
                .to_string();
            if !is_image(&mime) {
                return Err(Error::msg(format!(
                    "{name} isn't an image. Add a PNG, JPEG, GIF, WebP, AVIF, BMP, SVG or ICO file."
                )));
            }
            let id = gen_id();
            let dir = root.join(DIR).join(table_dir(table_id)).join(&id);
            fs::create_dir_all(&dir)?;
            created.push(dir.clone());
            let dest = dir.join(&name);
            fs::copy(src, &dest)
                .map_err(|e| Error::msg(format!("can't copy {}: {e}", src.display())))?;
            let thumb = make_thumb(&dest, &dir, &mime, meta.len()).map(|t| relative(table_id, &id, &t));
            out.push(Attachment {
                path: relative(table_id, &id, &name),
                id,
                name,
                mime,
                size: meta.len(),
                thumb,
            });
        }
        Ok(())
    })();
    match result {
        Ok(()) => Ok(out),
        Err(e) => {
            for dir in created {
                let _ = fs::remove_dir_all(dir);
            }
            Err(e)
        }
    }
}

/// Puts `file` in a cell, replacing whatever was there (a cell holds one
/// attachment). Returns the folder keys of the replaced files so the caller can
/// delete them once they're unreferenced. The file must be in the table's folder.
pub fn set_cell_file(
    conn: &Connection,
    table_id: i64,
    row_id: i64,
    column_id: i64,
    file: &Attachment,
) -> Result<HashSet<String>> {
    let col = db::get_column(conn, column_id)?;
    if col.table_id != table_id || col.kind != ColumnKind::File {
        return Err(Error::msg("not an image column"));
    }
    if !belongs_to(table_id, file) {
        return Err(Error::msg("the image isn't in this table's folder"));
    }
    let replaced = ids_in_cells(conn, table_id, &[column_id], Some(&[row_id]))?;
    let (t, c) = (data_table(table_id), col_name(column_id));
    let changed = conn.execute(
        &format!("UPDATE {t} SET {c} = ?, updated_at = ? WHERE id = ?"),
        rusqlite::params![convert::write_attachments(std::slice::from_ref(file)), db::now_ms(), row_id],
    )?;
    if changed == 0 {
        return Err(Error::msg("row not found"));
    }
    Ok(replaced)
}

/// The folder key of an attachment: "attachments/t3/<id>/<name>" -> "t3/<id>",
/// legacy "attachments/<id>/<name>" -> "<id>".
pub fn folder_key(a: &Attachment) -> Option<&str> {
    let rest = a.path.strip_prefix(DIR)?.strip_prefix('/')?;
    let key = &rest[..rest.rfind('/')?];
    valid_key(key).then_some(key)
}

/// Whether a cell of `table_id` may hold `a`: files in that table's folder,
/// plus legacy files not yet moved. Keeps tables from sharing files.
pub fn belongs_to(table_id: i64, a: &Attachment) -> bool {
    match folder_key(a) {
        Some(key) => match key.split_once('/') {
            Some((table, _)) => table == table_dir(table_id),
            None => true,
        },
        None => false,
    }
}

/// Attachment folder keys stored in the given cells of `file` columns. With
/// `rows` = None, every row of those columns is included.
pub fn ids_in_cells(
    conn: &Connection,
    table_id: i64,
    columns: &[i64],
    rows: Option<&[i64]>,
) -> Result<HashSet<String>> {
    let mut ids = HashSet::new();
    let t = data_table(table_id);
    for &col in columns {
        let c = col_name(col);
        let mut collect = |v: rusqlite::types::ValueRef<'_>| {
            for a in convert::read_attachments(v) {
                if let Some(id) = folder_key(&a) {
                    ids.insert(id.to_string());
                }
            }
        };
        match rows {
            Some(rows) => {
                let mut stmt = conn.prepare(&format!("SELECT {c} FROM {t} WHERE id = ?"))?;
                for row in rows {
                    let mut r = stmt.query([row])?;
                    if let Some(r) = r.next()? {
                        collect(r.get_ref(0)?);
                    }
                }
            }
            None => {
                let mut stmt = conn.prepare(&format!("SELECT {c} FROM {t} WHERE {c} IS NOT NULL"))?;
                let mut r = stmt.query([])?;
                while let Some(r) = r.next()? {
                    collect(r.get_ref(0)?);
                }
            }
        }
    }
    Ok(ids)
}

/// Ids of the `file` columns in a table (optionally only among `among`).
pub fn file_columns(conn: &Connection, table_id: i64, among: Option<&[i64]>) -> Result<Vec<i64>> {
    Ok(db::list_columns(conn, table_id)?
        .into_iter()
        .filter(|c| c.kind == ColumnKind::File && among.is_none_or(|ids| ids.contains(&c.id)))
        .map(|c| c.id)
        .collect())
}

/// Deletes the folders of `candidates` that no cell references any more.
/// Call after the change that dropped them has been committed; folders still
/// used elsewhere (e.g. by a duplicated row) are kept.
pub fn delete_unreferenced(conn: &Connection, root: &Path, candidates: HashSet<String>) -> Result<usize> {
    if candidates.is_empty() {
        return Ok(0);
    }
    let keep = referenced_ids(conn)?;
    let mut removed = 0;
    for key in candidates.difference(&keep) {
        // Only folder keys are resolved, never `..` or deeper paths.
        if !valid_key(key) {
            continue;
        }
        let Ok(dir) = resolve(root, &format!("{DIR}/{key}")) else { continue };
        if dir.is_dir() {
            fs::remove_dir_all(&dir)?;
            removed += 1;
        }
    }
    Ok(removed)
}

/// Attachment folder keys referenced by any `file` cell in any table.
fn referenced_ids(conn: &Connection) -> Result<HashSet<String>> {
    let mut ids = HashSet::new();
    let cols: Vec<(i64, i64)> = {
        let mut stmt = conn.prepare("SELECT id, table_id FROM gb_columns WHERE kind = 'file'")?;
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?
    };
    for (col, table) in cols {
        let c = col_name(col);
        let mut stmt = conn.prepare(&format!(
            "SELECT {c} FROM {} WHERE {c} IS NOT NULL",
            data_table(table)
        ))?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            for a in convert::read_attachments(row.get_ref(0)?) {
                if let Some(id) = folder_key(&a) {
                    ids.insert(id.to_string());
                }
            }
        }
    }
    Ok(ids)
}

/// Deletes a deleted table's image folder. Its cells are gone, and no other
/// table can reference files in it.
pub fn delete_table_dir(root: &Path, table_id: i64) -> Result<()> {
    let dir = root.join(DIR).join(table_dir(table_id));
    if dir.is_dir() {
        fs::remove_dir_all(&dir)?;
    }
    Ok(())
}

/// Deletes attachment folders that no cell references any more (removed
/// files, deleted rows / columns / tables), in every table's folder and
/// among legacy folders. Folders younger than `min_age` are kept so an import
/// that hasn't been saved to its cell yet is safe. Empty folders of tables
/// that no longer exist are removed too.
pub fn collect_garbage(conn: &Connection, root: &Path, min_age: Duration) -> Result<usize> {
    let dir = root.join(DIR);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Ok(0);
    };
    let keep = referenced_ids(conn)?;
    // A legacy folder that a cell expects in a table folder (a move not done
    // yet) is kept too.
    let pending: HashSet<&str> = keep.iter().filter_map(|k| k.split_once('/').map(|(_, id)| id)).collect();
    let tables: HashSet<String> = db::list_tables(conn)?.iter().map(|t| table_dir(t.id)).collect();
    let now = SystemTime::now();
    let old_enough = |p: &Path| {
        let age = fs::metadata(p)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|m| now.duration_since(m).ok())
            .unwrap_or_default();
        age >= min_age
    };
    let mut removed = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        if is_table_dir(&name) {
            // A table's folder: check each image folder in it.
            for file in fs::read_dir(&path).into_iter().flatten().flatten() {
                let key = format!("{name}/{}", file.file_name().to_string_lossy());
                let fp = file.path();
                if fp.is_dir() && !keep.contains(&key) && old_enough(&fp) && fs::remove_dir_all(&fp).is_ok() {
                    removed += 1;
                }
            }
            let empty = fs::read_dir(&path).map(|mut d| d.next().is_none()).unwrap_or(false);
            if empty && !tables.contains(&name) {
                let _ = fs::remove_dir(&path);
            }
        } else if !keep.contains(&name)
            && !pending.contains(name.as_str())
            && old_enough(&path)
            && fs::remove_dir_all(&path).is_ok()
        {
            removed += 1;
        }
    }
    Ok(removed)
}

/// Moves images stored before tables had their own folders
/// (`attachments/<id>/`) into their table's folder (`attachments/t<table>/<id>/`).
///
/// Cells are rewritten first, in one transaction, then the folders are moved.
/// If the app stops in between, the next start finds cells pointing at a
/// missing table folder whose legacy folder still exists and finishes the
/// move. A legacy folder used by several tables is copied so each table has
/// its own. Returns the number of folders moved or copied.
pub fn migrate_to_table_folders(conn: &mut Connection, root: &Path) -> Result<usize> {
    let cols: Vec<(i64, i64)> = {
        let mut stmt = conn.prepare("SELECT id, table_id FROM gb_columns WHERE kind = 'file'")?;
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?
    };

    // 1. Point every legacy path at its table's folder.
    let tx = conn.transaction()?;
    for &(col, table) in &cols {
        let (t, c) = (data_table(table), col_name(col));
        let rows: Vec<(i64, Vec<Attachment>)> = {
            let mut stmt = tx.prepare(&format!("SELECT id, {c} FROM {t} WHERE {c} IS NOT NULL"))?;
            let mut rows = stmt.query([])?;
            let mut out = Vec::new();
            while let Some(r) = rows.next()? {
                out.push((r.get(0)?, convert::read_attachments(r.get_ref(1)?)));
            }
            out
        };
        let mut update = tx.prepare(&format!("UPDATE {t} SET {c} = ? WHERE id = ?"))?;
        for (row, mut files) in rows {
            let mut changed = false;
            for a in &mut files {
                let Some(key) = folder_key(a).map(str::to_string) else { continue };
                if key.contains('/') {
                    continue;
                }
                let from = format!("{DIR}/{key}/");
                let to = format!("{DIR}/{}/{key}/", table_dir(table));
                a.path = a.path.replacen(&from, &to, 1);
                if let Some(thumb) = &mut a.thumb {
                    *thumb = thumb.replacen(&from, &to, 1);
                }
                changed = true;
            }
            if changed {
                update.execute(rusqlite::params![convert::write_attachments(&files), row])?;
            }
        }
    }
    tx.commit()?;

    // 2. Move the folders that cells now expect but that are still in the old place.
    let mut wanted: Vec<(String, Vec<String>)> = Vec::new(); // legacy id -> table folders needing it
    let mut keys: Vec<String> = referenced_ids(conn)?.into_iter().collect();
    keys.sort();
    for key in keys {
        let Some((table, id)) = key.split_once('/') else { continue };
        let (target, legacy) = (root.join(DIR).join(table).join(id), root.join(DIR).join(id));
        if target.exists() || !legacy.is_dir() {
            continue;
        }
        match wanted.iter_mut().find(|(l, _)| l == id) {
            Some((_, tables)) => tables.push(table.to_string()),
            None => wanted.push((id.to_string(), vec![table.to_string()])),
        }
    }
    let mut moved = 0;
    for (id, tables) in wanted {
        let legacy = root.join(DIR).join(&id);
        for (i, table) in tables.iter().enumerate() {
            let parent = root.join(DIR).join(table);
            fs::create_dir_all(&parent)?;
            let target = parent.join(&id);
            if i + 1 < tables.len() {
                copy_dir(&legacy, &target)?;
            } else {
                fs::rename(&legacy, &target)?;
            }
            moved += 1;
        }
    }
    Ok(moved)
}

/// Copies a folder of files (image folders hold no subfolders).
fn copy_dir(from: &Path, to: &Path) -> Result<()> {
    fs::create_dir_all(to)?;
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        if entry.path().is_file() {
            fs::copy(entry.path(), to.join(entry.file_name()))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::CellUpdate;
    use serde_json::json;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("gridbase-test-{name}-{}", gen_id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn sanitizes_names() {
        assert_eq!(sanitize_name("a/b\\c:d.txt"), "a_b_c_d.txt");
        assert_eq!(sanitize_name("..hidden"), "hidden");
        assert_eq!(sanitize_name("   "), "file");
        let long = format!("{}.pdf", "x".repeat(300));
        let s = sanitize_name(&long);
        assert!(s.len() <= 120 && s.ends_with(".pdf"));
    }

    #[test]
    fn resolve_rejects_escapes() {
        let root = Path::new("/data");
        assert!(resolve(root, "attachments/ab/c.png").is_ok());
        assert!(resolve(root, "attachments/../secret").is_err());
        assert!(resolve(root, "/etc/passwd").is_err());
        assert!(resolve(root, "other/x").is_err());
    }

    #[test]
    fn dropped_files_are_deleted_unless_still_referenced() {
        let src_dir = scratch("src2");
        let root = scratch("root2");
        let sources: Vec<PathBuf> = (0..4)
            .map(|i| {
                let p = src_dir.join(format!("f{i}.svg"));
                fs::write(&p, "<svg xmlns='http://www.w3.org/2000/svg'/>").unwrap();
                p
            })
            .collect();
        let mut conn = db::open_in_memory().unwrap();
        let t = db::list_tables(&conn).unwrap()[0].id;
        let files = import(&root, t, &sources).unwrap();
        assert!(files[0].path.starts_with(&format!("attachments/t{t}/")));
        let exists = |a: &Attachment| resolve(&root, &a.path).unwrap().exists();
        let col = db::create_column(&mut conn, t, "Files", ColumnKind::File, None).unwrap();
        let rows: Vec<i64> = db::query_rows(&conn, t, &Default::default(), 0, 10).unwrap().rows.iter().map(|r| r.id).collect();
        set_cell_file(&conn, t, rows[0], col.id, &files[0]).unwrap();
        set_cell_file(&conn, t, rows[1], col.id, &files[2]).unwrap();
        // A duplicate shares row 0's files.
        let dup = db::duplicate_row(&mut conn, t, rows[0]).unwrap().id;

        // Mirrors the update_cells command: collect, update, delete.
        let set = |conn: &mut Connection, row: i64, keep: &[Attachment]| {
            let dropped = ids_in_cells(conn, t, &[col.id], Some(&[row])).unwrap();
            db::update_cells(conn, t, &[CellUpdate { row_id: row, column_id: col.id, value: json!(keep) }]).unwrap();
            delete_unreferenced(conn, &root, dropped).unwrap()
        };

        // Removing f0 from row 0 keeps it: the duplicate still has it.
        assert_eq!(set(&mut conn, rows[0], &files[1..2]), 0);
        assert!(exists(&files[0]));
        // Removing it from the duplicate too deletes it right away.
        assert_eq!(set(&mut conn, dup, &files[1..2]), 1);
        assert!(!exists(&files[0]) && exists(&files[1]));

        // Deleting row 1 deletes f2 (only it used f2).
        let cols = file_columns(&conn, t, None).unwrap();
        let dropped = ids_in_cells(&conn, t, &cols, Some(&[rows[1]])).unwrap();
        db::delete_rows(&mut conn, t, &[rows[1]]).unwrap();
        assert_eq!(delete_unreferenced(&conn, &root, dropped).unwrap(), 1);
        assert!(!exists(&files[2]));

        // Converting the column away from files drops the rest (f1, shared by two rows).
        let dropped = ids_in_cells(&conn, t, &[col.id], None).unwrap();
        db::change_column_kind(&mut conn, col.id, ColumnKind::Text).unwrap();
        assert_eq!(delete_unreferenced(&conn, &root, dropped).unwrap(), 1);
        assert!(!exists(&files[1]));
        // f3 was never attached: targeted cleanup leaves unrelated folders alone.
        assert!(exists(&files[3]));

        // Another table has its own folder, and can't take the first table's files.
        let t2 = db::create_default_table(&mut conn, "Other").unwrap().id;
        let col2 = db::create_column(&mut conn, t2, "Files", ColumnKind::File, None).unwrap();
        let r2 = db::query_rows(&conn, t2, &Default::default(), 0, 1).unwrap().rows[0].id;
        assert!(set_cell_file(&conn, t2, r2, col2.id, &files[3]).is_err());
        db::update_cells(&mut conn, t2, &[CellUpdate { row_id: r2, column_id: col2.id, value: json!([files[3]]) }]).unwrap();
        assert_eq!(db::get_row(&conn, t2, r2).unwrap().cells[&col2.id.to_string()], json!([]));
        let own = import(&root, t2, &sources[..1]).unwrap().pop().unwrap();
        assert!(own.path.starts_with(&format!("attachments/t{t2}/")));
        set_cell_file(&conn, t2, r2, col2.id, &own).unwrap();

        // Deleting a table deletes its folder as a whole; other tables' stay.
        db::delete_table(&mut conn, t2).unwrap();
        delete_table_dir(&root, t2).unwrap();
        assert!(!root.join(DIR).join(table_dir(t2)).exists());
        assert!(exists(&files[3]));
        let left: Vec<_> = fs::read_dir(root.join(DIR)).unwrap().flatten().map(|e| e.file_name()).collect();
        assert_eq!(left, vec![std::ffi::OsString::from(table_dir(t))]);

        // Ids that aren't plain folder names are ignored, never resolved outside.
        let evil: HashSet<String> =
            ["..", "../x", "a/b", "t1/..", "t1/a/b", "t/x", ""].into_iter().map(String::from).collect();
        assert_eq!(delete_unreferenced(&conn, &root, evil).unwrap(), 0);
        assert!(root.exists());

        fs::remove_dir_all(src_dir).ok();
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn import_replace_and_gc() {
        let src_dir = scratch("src");
        let root = scratch("root");
        let doc = src_dir.join("icon.svg");
        fs::write(&doc, "<svg/>").unwrap();
        let png = src_dir.join("pixel.png");
        image::RgbaImage::from_pixel(400, 200, image::Rgba([10, 20, 30, 128])).save(&png).unwrap();

        let mut conn = db::open_in_memory().unwrap();
        let t = db::list_tables(&conn).unwrap()[0].id;
        let tdir = root.join(DIR).join(table_dir(t));
        let files = import(&root, t, &[doc.clone(), png.clone()]).unwrap();
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].name, "icon.svg");
        assert_eq!(files[0].mime, "image/svg+xml");
        assert_eq!(files[0].size, 6);
        assert!(files[0].thumb.is_none());
        assert_eq!(fs::read_to_string(resolve(&root, &files[0].path).unwrap()).unwrap(), "<svg/>");

        // Only images are accepted, and a refused file leaves nothing behind.
        let text = src_dir.join("notes.txt");
        fs::write(&text, "hello").unwrap();
        let before = fs::read_dir(&tdir).unwrap().count();
        let err = import(&root, t, &[text]).unwrap_err().to_string();
        assert!(err.contains("isn't an image"), "{err}");
        assert_eq!(fs::read_dir(&tdir).unwrap().count(), before);
        assert_eq!(files[1].mime, "image/png");
        let thumb = image::open(resolve(&root, files[1].thumb.as_ref().unwrap()).unwrap()).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (192, 96));

        // A failing source rolls back what this call copied.
        let before = fs::read_dir(&tdir).unwrap().count();
        assert!(import(&root, t, &[doc.clone(), src_dir.join("missing.png")]).is_err());
        assert_eq!(fs::read_dir(&tdir).unwrap().count(), before);

        let col = db::create_column(&mut conn, t, "Files", ColumnKind::File, None).unwrap();
        let row = db::query_rows(&conn, t, &Default::default(), 0, 10).unwrap().rows[0].id;
        assert!(set_cell_file(&conn, t, row, col.id, &files[0]).unwrap().is_empty());
        // A cell holds one file: setting another replaces it and reports the old one.
        let replaced = set_cell_file(&conn, t, row, col.id, &files[1]).unwrap();
        assert_eq!(replaced, HashSet::from([format!("t{t}/{}", files[0].id)]));
        let cell = db::get_row(&conn, t, row).unwrap().cells[&col.id.to_string()].clone();
        assert_eq!(cell, json!([files[1]]));
        assert!(set_cell_file(&conn, t, -1, col.id, &files[1]).is_err());

        // The replaced SVG's folder is now orphaned.
        assert_eq!(collect_garbage(&conn, &root, Duration::from_secs(3600)).unwrap(), 0);
        assert_eq!(collect_garbage(&conn, &root, Duration::ZERO).unwrap(), 1);
        assert!(!resolve(&root, &files[0].path).unwrap().exists());
        assert!(resolve(&root, &files[1].path).unwrap().exists());

        // An empty folder of a deleted table is removed; the live table's stays.
        fs::create_dir_all(root.join(DIR).join("t999")).unwrap();
        collect_garbage(&conn, &root, Duration::ZERO).unwrap();
        assert!(!root.join(DIR).join("t999").exists() && tdir.exists());

        fs::remove_dir_all(src_dir).ok();
        fs::remove_dir_all(root).ok();
    }

    /// Writes a legacy `attachments/<id>/<name>` folder and its metadata.
    fn legacy_file(root: &Path, id: &str) -> Attachment {
        let dir = root.join(DIR).join(id);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("a.png"), "png").unwrap();
        fs::write(dir.join(".thumb.png"), "thumb").unwrap();
        Attachment {
            id: id.into(),
            name: "a.png".into(),
            mime: "image/png".into(),
            size: 3,
            path: format!("{DIR}/{id}/a.png"),
            thumb: Some(format!("{DIR}/{id}/.thumb.png")),
        }
    }

    fn cell(conn: &Connection, t: i64, row: i64, col: i64) -> Vec<Attachment> {
        serde_json::from_value(db::get_row(conn, t, row).unwrap().cells[&col.to_string()].clone()).unwrap()
    }

    #[test]
    fn migrates_legacy_folders_into_table_folders() {
        let root = scratch("migrate");
        let mut conn = db::open_in_memory().unwrap();
        let t1 = db::list_tables(&conn).unwrap()[0].id;
        let t2 = db::create_default_table(&mut conn, "Other").unwrap().id;
        let c1 = db::create_column(&mut conn, t1, "Img", ColumnKind::File, None).unwrap().id;
        let c2 = db::create_column(&mut conn, t2, "Img", ColumnKind::File, None).unwrap().id;
        let r1 = db::query_rows(&conn, t1, &Default::default(), 0, 2).unwrap().rows.iter().map(|r| r.id).collect::<Vec<_>>();
        let r2 = db::query_rows(&conn, t2, &Default::default(), 0, 1).unwrap().rows[0].id;
        let (solo, shared) = (legacy_file(&root, "solo"), legacy_file(&root, "shared"));
        let write = |conn: &Connection, t: i64, c: i64, row: i64, a: &Attachment| {
            conn.execute(
                &format!("UPDATE {} SET {} = ? WHERE id = ?", data_table(t), col_name(c)),
                rusqlite::params![convert::write_attachments(std::slice::from_ref(a)), row],
            )
            .unwrap();
        };
        write(&conn, t1, c1, r1[0], &solo);
        write(&conn, t1, c1, r1[1], &shared);
        write(&conn, t2, c2, r2, &shared); // one legacy folder used by two tables

        assert_eq!(migrate_to_table_folders(&mut conn, &root).unwrap(), 3);
        let moved = &cell(&conn, t1, r1[0], c1)[0];
        assert_eq!(moved.path, format!("{DIR}/t{t1}/solo/a.png"));
        assert_eq!(moved.thumb.as_deref(), Some(format!("{DIR}/t{t1}/solo/.thumb.png").as_str()));
        for (t, row, c) in [(t1, r1[1], c1), (t2, r2, c2)] {
            let a = &cell(&conn, t, row, c)[0];
            assert_eq!(a.path, format!("{DIR}/t{t}/shared/a.png"));
            assert_eq!(fs::read_to_string(resolve(&root, &a.path).unwrap()).unwrap(), "png");
        }
        assert!(!root.join(DIR).join("solo").exists() && !root.join(DIR).join("shared").exists());
        // Running again changes nothing.
        assert_eq!(migrate_to_table_folders(&mut conn, &root).unwrap(), 0);

        // Stopped after the cells were rewritten but before the move: the
        // legacy folder survives cleanup, and the next run finishes the move.
        let late = legacy_file(&root, "late");
        let mut expected = late.clone();
        expected.path = format!("{DIR}/t{t1}/late/a.png");
        expected.thumb = Some(format!("{DIR}/t{t1}/late/.thumb.png"));
        write(&conn, t1, c1, r1[0], &expected);
        // Only the image it replaced (solo) is cleaned up.
        assert_eq!(collect_garbage(&conn, &root, Duration::ZERO).unwrap(), 1);
        assert!(!root.join(DIR).join(table_dir(t1)).join("solo").exists());
        assert!(root.join(DIR).join("late").exists());
        assert_eq!(migrate_to_table_folders(&mut conn, &root).unwrap(), 1);
        assert!(resolve(&root, &expected.path).unwrap().exists());
        assert_eq!(collect_garbage(&conn, &root, Duration::ZERO).unwrap(), 0);

        fs::remove_dir_all(root).ok();
    }
}
