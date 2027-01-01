# Gridbase

Notion-style tables on a spreadsheet grid, backed by SQLite.

![Gridbase showing the generated “Engineering tasks (sample)” table: 1,000 rows with status, priority, tags, estimates, due dates and links](docs/screenshot.png)

**Stack:** Tauri v2 (Rust) · rusqlite · React + TypeScript + Vite · TanStack Table + Virtual · Tailwind CSS v4 + shadcn/ui · Zustand

## Develop

```sh
pnpm install
pnpm tauri dev          # run the desktop app with hot reload
pnpm tauri build        # release bundle
cd src-tauri && cargo test   # backend tests
```

The database lives in the app data dir (`~/.local/share/dev.gridbase.desktop/gridbase.sqlite` on Linux).
Images are stored next to it, in one folder per table: `attachments/t<table id>/`.
Each description is also a Markdown file of its own, in its table's folder:
`descriptions/t<table id>/r<row id>_c<column id>.md`. A file edited outside Gridbase is
read back in when the app next starts.
Set `GRIDBASE_DB=/path/to/file.sqlite` to use a different file.

## How it works

- **Storage** (`src-tauri/src/db.rs`): table/column metadata lives in `gb_tables` / `gb_columns`.
  Each user table is a real SQLite table `data_<id>` with one untyped column `c_<id>` per property,
  so sort, filter and search run as SQL (`query.rs`). Rows have a fractional `position` for manual order.
- **Types** (`convert.rs`): text, description, number, checkbox, select, multi-select, date, URL, image. Changing a
  property's type converts existing values; pasted text is coerced per type (unknown options are created).
- **Frontend** (`src/store/useGrid.ts`): rows are fetched in 100-row pages as the virtualizer
  scrolls, so 100k-row tables stay smooth. Edits are optimistic.
- **Descriptions** (`descriptions.rs`, `src/components/DescriptionPanel.tsx`): Markdown, edited in a
  WYSIWYG editor (TipTap) with a formatting toolbar at the top: text and headings 1–3, bold, italic,
  strikethrough, bullet and numbered lists, quotes, undo and redo. The grid shows them without the symbols.
- **Side panel** (`src/components/SidePanel.tsx`): description and image cells open in a panel on
  the right, which follows the selected cell. Other types are edited in the grid.
- **Grid** (`src/components/grid/`): TanStack Table owns column sizing and sort state; TanStack
  Virtual renders only visible rows. Keyboard input goes through a hidden textarea so native
  copy/paste works in WebKitGTK.

## Keyboard

| Keys | Action |
|---|---|
| Arrows / Tab / Enter | Move · Enter edits the cell (toggles checkboxes, opens descriptions and images in the side panel) |
| Shift + arrows / click | Extend selection |
| Ctrl + arrows, Home/End | Jump to edge |
| Type any character | Start editing with that character |
| Delete / Backspace | Clear selected cells |
| Ctrl+C / Ctrl+X / Ctrl+V | Copy / cut / paste as TSV (spreadsheet compatible) |
| Ctrl+A | Select all |
| Ctrl+F | Search |
| Alt + ↑ / ↓ (in the side panel) | Previous / next row |
| Esc | Cancel edit / close the side panel / collapse selection |

## Downloads and updates

Release builds provide a Linux x86-64 AppImage, a Windows x86-64 NSIS installer,
and macOS DMGs for Apple Silicon and Intel. In Gridbase, choose **Check for
updates** in the sidebar; installing an available signed update restarts the app.
The Linux updater applies to the AppImage distribution. Updates use the latest
published GitHub Release; draft releases are not offered to users.

Updater signatures authenticate updates but are not operating-system code
signatures. Windows SmartScreen may warn about unsigned installers. macOS builds
are ad-hoc signed and not Apple-notarized, so Gatekeeper may block them.

To release, keep the app versions in `package.json`, `src-tauri/Cargo.toml`, and
`src-tauri/tauri.conf.json` synchronized, then run the Build and release workflow
or push a matching `v<version>` tag. The workflow creates a draft release; inspect
all platform artifacts and `latest.json` before publishing it. The Linux job also
attaches `…AppImage.packages.tsv` and `…AppImage.sources.tar`: the Ubuntu system
libraries bundled in the AppImage and their complete sources, which their LGPL
licenses require to be available (`scripts/appimage-sources.py`). A release must
not be published without them. The updater signing
private key and password are stored as GitHub Actions secrets; keep an offline
backup of the key, as changing it prevents existing installations from updating.

## License and third-party software

Gridbase is licensed under the [Apache License 2.0](LICENSE). Third-party
components have their own licenses; see [Third-party notices](THIRD_PARTY_NOTICES.md)
and [collected license texts](THIRD_PARTY_LICENSES.txt). The inventory includes
build-time and platform-specific packages, and marks which ones each release build
distributes. Where a published package contains no license file, the text was taken
from its upstream source, and the notices list each source. The notices also list
open items, such as the system libraries bundled in the Linux AppImage. Review the
inventory and applicable notices for each release.
