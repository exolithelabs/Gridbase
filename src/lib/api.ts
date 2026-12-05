import { invoke } from "@tauri-apps/api/core";
import type {
  Attachment,
  CellUpdate,
  Column,
  ColumnKind,
  ColumnPatch,
  Row,
  RowAnchor,
  RowPage,
  TableMeta,
  TextUpdate,
  ViewQuery,
} from "./types";

/** Typed wrappers around the Rust commands in src-tauri/src/commands.rs. */
export const api = {
  listTables: () => invoke<TableMeta[]>("list_tables"),
  createTable: (name: string) => invoke<TableMeta>("create_table", { name }),
  renameTable: (tableId: number, name: string) =>
    invoke<void>("rename_table", { tableId, name }),
  saveView: (tableId: number, view: ViewQuery) =>
    invoke<void>("save_view", { tableId, view }),
  deleteTable: (tableId: number) => invoke<void>("delete_table", { tableId }),

  listColumns: (tableId: number) =>
    invoke<Column[]>("list_columns", { tableId }),
  createColumn: (
    tableId: number,
    name: string,
    kind: ColumnKind,
    index?: number,
  ) =>
    invoke<Column>("create_column", {
      tableId,
      name,
      kind,
      index: index ?? null,
    }),
  updateColumn: (columnId: number, patch: ColumnPatch) =>
    invoke<Column>("update_column", { columnId, patch }),
  changeColumnKind: (columnId: number, kind: ColumnKind) =>
    invoke<Column>("change_column_kind", { columnId, kind }),
  moveColumn: (columnId: number, index: number) =>
    invoke<Column[]>("move_column", { columnId, index }),
  deleteColumn: (columnId: number) =>
    invoke<void>("delete_column", { columnId }),

  queryRows: (tableId: number, view: ViewQuery, offset: number, limit: number) =>
    invoke<RowPage>("query_rows", { tableId, view, offset, limit }),
  createRow: (tableId: number, anchor?: RowAnchor) =>
    invoke<Row>("create_row", { tableId, anchor: anchor ?? null }),
  duplicateRow: (tableId: number, rowId: number) =>
    invoke<Row>("duplicate_row", { tableId, rowId }),
  deleteRows: (tableId: number, rowIds: number[]) =>
    invoke<void>("delete_rows", { tableId, rowIds }),
  updateCells: (tableId: number, updates: CellUpdate[]) =>
    invoke<void>("update_cells", { tableId, updates }),
  pasteText: (tableId: number, updates: TextUpdate[]) =>
    invoke<Column[]>("paste_text", { tableId, updates }),

  attachmentsRoot: () => invoke<string>("attachments_root"),
  /** Copies a file into the attachments folder, replacing the cell's attachment. */
  importAttachment: (tableId: number, rowId: number, columnId: number, path: string) =>
    invoke<Attachment>("import_attachment", { tableId, rowId, columnId, path }),
  readAttachment: (path: string) => invoke<ArrayBuffer>("read_attachment", { path }),
  openAttachment: (path: string) => invoke<void>("open_attachment", { path }),
};
