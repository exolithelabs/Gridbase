# AGENTS.md — working in this repository

Instructions for coding agents (and humans using agent tools) in the **Gridbase** repository.

## Source of truth

| Trust | Source |
|---|---|
| **Highest** | App code under `src-tauri/` and `src/` and the Rust tests |
| **Medium** | `README.md` |

## Repository layout

| Path | Role |
|---|---|
| `src-tauri/` | Rust + Tauri v2 desktop app (`gridbase`): SQLite storage via rusqlite, Tauri commands (`commands.rs`, registered in `lib.rs`), updater and dialog plugins |
| `src/` | React 19 + TypeScript + Vite UI: TanStack Table + Virtual grid, Tailwind CSS v4 + shadcn/ui (`src/components/ui/`), Zustand store |
| `.github/workflows/release.yml` | Build and release workflow (AppImage, NSIS, macOS DMGs, signed `latest.json`) |
| `docs/` | README screenshot |

## Data model (do not invent another)

One SQLite file: `~/.local/share/dev.gridbase.desktop/gridbase.sqlite` on Linux, or `GRIDBASE_DB=/path/to/file.sqlite`.

- `gb_tables` (id, name, icon, position, view JSON) and `gb_columns` (table_id, name, kind, position, width, options JSON) hold metadata (`src-tauri/src/db.rs`).
- Each user table is a real SQLite table `data_<id>` (`id`, `position`, `created_at`, `updated_at`) with one untyped column `c_<id>` per property. Sort, filter and search run as SQL (`query.rs`).
- Row order is a fractional `position` (REAL); columns and tables order the same way.
- Property kinds: text, description, number, checkbox, select, multi-select, date, URL, image (internal kind `file`). Changing a kind converts existing values, and pasted text is coerced per kind, creating unknown options (`convert.rs`).
- Descriptions are Markdown. Each non-empty one is also a file, `descriptions/t<table id>/r<row id>_c<column id>.md` next to the database (one folder per table). The cell keeps the same text for SQL sort/filter/search; every command that changes description cells, rows, columns or tables brings the files in step afterwards (`descriptions.rs`, called from `commands.rs`). At startup `descriptions::reconcile` reads in files edited outside the app (newer than their row), writes missing ones and removes orphans. Empty descriptions have no file.
- Image cells hold one image (PNG, JPEG, GIF, WebP, AVIF, BMP, SVG, ICO), copied into the table's own folder, `attachments/t<table id>/<image id>/<name>` next to the database, and shown through the asset protocol. Tables never share image files: a cell only accepts files from its table's folder, and deleting a table deletes its folder. Images from the older flat layout (`attachments/<id>/`) are moved into their table's folder at startup (`migrate_to_table_folders`). `attachments.rs` refuses other files; older cells may still hold non-image files, which the side panel offers to open externally.

## Frontend

- `src/lib/api.ts` wraps every Tauri command; `src/lib/types.ts` mirrors `src-tauri/src/models.rs`. Change both sides together.
- `src/store/useGrid.ts` fetches rows in 100-row pages as the virtualizer scrolls, so 100k-row tables stay smooth. Edits are optimistic.
- `src/components/grid/`: TanStack Table owns column sizing and sort state. Keyboard input goes through a hidden textarea so native copy/paste works in WebKitGTK. Copy/paste is TSV (`src/lib/tsv.ts`).
- `src/components/SidePanel.tsx`: description and image cells open in a side panel that follows the selected cell.
- `src/components/DescriptionPanel.tsx`: the description editor, modelled on Weave's note editor: TipTap WYSIWYG Markdown (`src/lib/markdown.ts`: headings 1–3, bold, italic, strike, lists, quotes, code; no links; single line breaks kept) with a formatting toolbar at the top. Opening a description never rewrites it; only edits save.
- If you change keyboard behaviour, update the Keyboard table in `README.md`.

## Dev & test loop

Use **pnpm**, not npm.

```bash
pnpm install
pnpm build                                   # tsc -b + vite build (type check)
cargo test --manifest-path src-tauri/Cargo.toml  # backend tests (db, convert, attachments, descriptions)
pnpm tauri dev                               # run the desktop app with hot reload
pnpm tauri build                             # release bundle
```

## Releases

Keep the version the same in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`. The release workflow runs on a `v<version>` tag or manually and creates a **draft** release. The Linux job also attaches the AppImage's bundled Ubuntu libraries list and their sources (`scripts/appimage-sources.py`; see THIRD_PARTY_NOTICES.md, "Linux AppImage: bundled system libraries"); it fails rather than release without them. If the AppImage's bundled libraries change (Tauri or runner upgrades), update that notices section. Never publish it, rotate the updater key or touch the signing secrets unless the user asks.

## License

Gridbase is **Apache-2.0** (`LICENSE`; `license` in `Cargo.toml` and `package.json`). Third-party notices are in `THIRD_PARTY_NOTICES.md` and `THIRD_PARTY_LICENSES.txt`. When you add, remove or upgrade a dependency, update them in the same change, or tell the user they are out of date.

## Work tracking (OpenBoard)

Work on this repository is tracked on the local **OpenBoard** board, project key **`GRD`** (linked to this repo). Update it at three points:

- **Before coding starts**: find or create the `GRD-n` item for the request and claim it, before the first edit.
- **During the work, when needed**: append a note when the scope changes, something is found, tests fail, a decision is made, the work is blocked, or a follow-up appears (add follow-ups to Backlog right away).
- **After the work**: verify, append a closing note (what changed, how it was verified), record the commit id, and move it to Done only when complete and verified (or release it with a status note).

Never delete items; archive instead. Full workflow: `.claude/skills/openboard/SKILL.md` (`openboard --help` for the command).
