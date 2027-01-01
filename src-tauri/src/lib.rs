mod attachments;
mod commands;
mod convert;
mod db;
mod descriptions;
mod error;
mod models;
mod query;

use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            // GRIDBASE_DB overrides the database location (handy for testing).
            let path = match std::env::var_os("GRIDBASE_DB") {
                Some(p) => PathBuf::from(p),
                None => {
                    let dir = app.path().app_data_dir()?;
                    std::fs::create_dir_all(&dir)?;
                    dir.join("gridbase.sqlite")
                }
            };
            log::info!("opening database at {}", path.display());
            let mut conn = db::open(&path)?;
            let root = path
                .parent()
                .map(|p| p.to_path_buf())
                .filter(|p| !p.as_os_str().is_empty())
                .unwrap_or_else(|| PathBuf::from("."));
            let root = std::fs::canonicalize(&root).unwrap_or(root);
            // Attachments are served to the webview (thumbnails, image/video
            // previews) through the asset protocol, scoped to this folder only.
            let dir = root.join(attachments::DIR);
            std::fs::create_dir_all(&dir)?;
            app.asset_protocol_scope().allow_directory(&dir, true)?;
            // Each table keeps its images in its own folder; move older ones there.
            // Cleanup is skipped if that failed, so no unmoved image is lost.
            match attachments::migrate_to_table_folders(&mut conn, &root) {
                Ok(n) => {
                    if n > 0 {
                        log::info!("moved {n} image folder(s) into their table's folder");
                    }
                    match attachments::collect_garbage(&conn, &root, Duration::from_secs(600)) {
                        Ok(0) => {}
                        Ok(n) => log::info!("removed {n} unreferenced attachment folder(s)"),
                        Err(e) => log::warn!("attachment cleanup failed: {e}"),
                    }
                }
                Err(e) => log::warn!("moving images into table folders failed: {e}"),
            }
            // Each description is also a Markdown file in its table's folder.
            match descriptions::reconcile(&mut conn, &root) {
                Ok(r) if r == descriptions::Reconciled::default() => {}
                Ok(r) => log::info!(
                    "description files: {} read from disk, {} written, {} removed",
                    r.imported, r.written, r.removed
                ),
                Err(e) => log::warn!("checking description files failed: {e}"),
            }
            app.manage(commands::AppDb { conn: Mutex::new(conn), root });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::list_tables,
            commands::create_table,
            commands::rename_table,
            commands::save_view,
            commands::delete_table,
            commands::list_columns,
            commands::create_column,
            commands::update_column,
            commands::change_column_kind,
            commands::move_column,
            commands::delete_column,
            commands::query_rows,
            commands::create_row,
            commands::duplicate_row,
            commands::delete_rows,
            commands::update_cells,
            commands::paste_text,
            commands::attachments_root,
            commands::import_attachment,
            commands::open_attachment,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Gridbase");
}
