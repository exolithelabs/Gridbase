//! Files attached to `file` cells.
//!
//! Imported files are copied to `<db dir>/attachments/<id>/<original name>`
//! (one folder per file keeps the original name without collisions). Raster
//! images also get a small `.thumb.png` / `.thumb.jpg` next to them for the
//! grid. Cells store only the metadata (`Attachment`), with paths relative to
//! the database directory so the folder can be moved as a whole.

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

fn relative(id: &str, file: &str) -> String {
    format!("{DIR}/{id}/{file}")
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

/// Copies `sources` into the attachments folder and returns their metadata.
/// On failure, files already copied by this call are removed again.
pub fn import(root: &Path, sources: &[PathBuf]) -> Result<Vec<Attachment>> {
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
            let id = gen_id();
            let dir = root.join(DIR).join(&id);
            fs::create_dir_all(&dir)?;
            created.push(dir.clone());
            let dest = dir.join(&name);
            fs::copy(src, &dest)
                .map_err(|e| Error::msg(format!("can't copy {}: {e}", src.display())))?;
            let mime = mime_guess::from_path(&name)
                .first_raw()
                .unwrap_or("application/octet-stream")
                .to_string();
            let thumb = make_thumb(&dest, &dir, &mime, meta.len()).map(|t| relative(&id, &t));
            out.push(Attachment {
                path: relative(&id, &name),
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
/// attachment). Returns the folder ids of the replaced files so the caller can
/// delete them once they're unreferenced.
pub fn set_cell_file(
    conn: &Connection,
    table_id: i64,
    row_id: i64,
    column_id: i64,
    file: &Attachment,
) -> Result<HashSet<String>> {
    let col = db::get_column(conn, column_id)?;
    if col.table_id != table_id || col.kind != ColumnKind::File {
        return Err(Error::msg("not an attachment column"));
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

/// The folder id of an attachment: "attachments/<id>/<name>" -> <id>.
fn folder_id(a: &Attachment) -> Option<&str> {
    a.path.split('/').nth(1)
}

/// Attachment folder ids stored in the given cells of `file` columns. With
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
                if let Some(id) = folder_id(&a) {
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
    for id in candidates.difference(&keep) {
        // resolve() refuses anything that isn't a plain folder under attachments/.
        let Ok(dir) = resolve(root, &format!("{DIR}/{id}")) else { continue };
        if dir.is_dir() {
            fs::remove_dir_all(&dir)?;
            removed += 1;
        }
    }
    Ok(removed)
}

/// Attachment folder ids referenced by any `file` cell in any table.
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
                if let Some(id) = folder_id(&a) {
                    ids.insert(id.to_string());
                }
            }
        }
    }
    Ok(ids)
}

/// Deletes attachment folders that no cell references any more (removed
/// files, deleted rows / columns / tables). Folders younger than `min_age`
/// are kept so an import that hasn't been saved to its cell yet is safe.
pub fn collect_garbage(conn: &Connection, root: &Path, min_age: Duration) -> Result<usize> {
    let dir = root.join(DIR);
    let Ok(entries) = fs::read_dir(&dir) else {
        return Ok(0);
    };
    let keep = referenced_ids(conn)?;
    let now = SystemTime::now();
    let mut removed = 0;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if keep.contains(&name) || !entry.path().is_dir() {
            continue;
        }
        let age = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|m| now.duration_since(m).ok())
            .unwrap_or_default();
        if age >= min_age && fs::remove_dir_all(entry.path()).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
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
                let p = src_dir.join(format!("f{i}.txt"));
                fs::write(&p, "x").unwrap();
                p
            })
            .collect();
        let files = import(&root, &sources).unwrap();
        let exists = |a: &Attachment| resolve(&root, &a.path).unwrap().exists();

        let mut conn = db::open_in_memory().unwrap();
        let t = db::list_tables(&conn).unwrap()[0].id;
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

        // Deleting a table (or column) with files deletes them too.
        let t2 = db::create_default_table(&mut conn, "Other").unwrap().id;
        let col2 = db::create_column(&mut conn, t2, "Files", ColumnKind::File, None).unwrap();
        let r2 = db::query_rows(&conn, t2, &Default::default(), 0, 1).unwrap().rows[0].id;
        set_cell_file(&conn, t2, r2, col2.id, &files[3]).unwrap();
        let dropped = ids_in_cells(&conn, t2, &file_columns(&conn, t2, None).unwrap(), None).unwrap();
        db::delete_table(&mut conn, t2).unwrap();
        assert_eq!(delete_unreferenced(&conn, &root, dropped).unwrap(), 1);
        assert!(!exists(&files[3]));
        assert_eq!(fs::read_dir(root.join(DIR)).unwrap().count(), 0);

        // Ids that aren't plain folder names are ignored, never resolved outside.
        let evil: HashSet<String> = ["..".to_string(), "../x".to_string(), "a/b".to_string()].into();
        assert_eq!(delete_unreferenced(&conn, &root, evil).unwrap(), 0);
        assert!(root.exists());

        fs::remove_dir_all(src_dir).ok();
        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn import_replace_and_gc() {
        let src_dir = scratch("src");
        let root = scratch("root");
        let doc = src_dir.join("notes.txt");
        fs::write(&doc, "hello").unwrap();
        let png = src_dir.join("pixel.png");
        image::RgbaImage::from_pixel(400, 200, image::Rgba([10, 20, 30, 128])).save(&png).unwrap();

        let files = import(&root, &[doc.clone(), png.clone()]).unwrap();
        assert_eq!(files.len(), 2);
        assert_eq!(files[0].name, "notes.txt");
        assert_eq!(files[0].mime, "text/plain");
        assert_eq!(files[0].size, 5);
        assert!(files[0].thumb.is_none());
        assert_eq!(fs::read_to_string(resolve(&root, &files[0].path).unwrap()).unwrap(), "hello");
        assert_eq!(files[1].mime, "image/png");
        let thumb = image::open(resolve(&root, files[1].thumb.as_ref().unwrap()).unwrap()).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (192, 96));

        // A failing source rolls back what this call copied.
        let before = fs::read_dir(root.join(DIR)).unwrap().count();
        assert!(import(&root, &[doc.clone(), src_dir.join("missing.bin")]).is_err());
        assert_eq!(fs::read_dir(root.join(DIR)).unwrap().count(), before);

        let mut conn = db::open_in_memory().unwrap();
        let t = db::list_tables(&conn).unwrap()[0].id;
        let col = db::create_column(&mut conn, t, "Files", ColumnKind::File, None).unwrap();
        let row = db::query_rows(&conn, t, &Default::default(), 0, 10).unwrap().rows[0].id;
        assert!(set_cell_file(&conn, t, row, col.id, &files[0]).unwrap().is_empty());
        // A cell holds one file: setting another replaces it and reports the old one.
        let replaced = set_cell_file(&conn, t, row, col.id, &files[1]).unwrap();
        assert_eq!(replaced, HashSet::from([files[0].id.clone()]));
        let cell = db::get_row(&conn, t, row).unwrap().cells[&col.id.to_string()].clone();
        assert_eq!(cell, json!([files[1]]));
        assert!(set_cell_file(&conn, t, -1, col.id, &files[1]).is_err());

        // The replaced text file's folder is now orphaned.
        assert_eq!(collect_garbage(&conn, &root, Duration::from_secs(3600)).unwrap(), 0);
        assert_eq!(collect_garbage(&conn, &root, Duration::ZERO).unwrap(), 1);
        assert!(!resolve(&root, &files[0].path).unwrap().exists());
        assert!(resolve(&root, &files[1].path).unwrap().exists());

        fs::remove_dir_all(src_dir).ok();
        fs::remove_dir_all(root).ok();
    }
}
