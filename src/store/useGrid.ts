import { create } from "zustand";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { api } from "@/lib/api";
import { IMAGE_EXTENSIONS, setAttachmentsRoot } from "@/lib/attachments";
import { emptyValue, opensInPanel } from "@/lib/columns";
import type {
  Attachment,
  CellValue,
  Column,
  ColumnKind,
  ColumnPatch,
  Row,
  TableMeta,
  ViewQuery,
} from "@/lib/types";

export const PAGE_SIZE = 100;

export interface CellPos {
  row: number;
  col: number;
}

export interface Selection {
  anchor: CellPos;
  focus: CellPos;
}

export interface Range {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
}

export function selectionRange(sel: Selection): Range {
  return {
    r0: Math.min(sel.anchor.row, sel.focus.row),
    r1: Math.max(sel.anchor.row, sel.focus.row),
    c0: Math.min(sel.anchor.col, sel.focus.col),
    c1: Math.max(sel.anchor.col, sel.focus.col),
  };
}

interface Page {
  version: number;
  rows: Row[];
}

interface Editing {
  row: number;
  col: number;
  /** Text typed to start editing; replaces the cell's contents. */
  seed?: string;
}

/** The description or attachment cell shown in the side panel, tracked by id so it survives row moves. */
export interface PanelTarget {
  rowId: number;
  columnId: number;
  /** Draft carried over from the inline editor; replaces the cell's text. */
  seed?: string;
  /** Set when opened for editing; following the grid selection leaves focus alone. */
  autoFocus?: boolean;
  /** Which of an attachment cell's files to show (older cells can hold several). */
  fileIndex?: number;
}

type PanelOptions = Pick<PanelTarget, "seed" | "autoFocus" | "fileIndex">;

// Shared so selectors that read a missing cell get a stable value.
const NO_FILES: Attachment[] = [];

interface ConfirmRequest {
  title: string;
  description?: string;
  confirmLabel?: string;
  onConfirm: () => void;
}

type Theme = "light" | "dark";

interface GridState {
  ready: boolean;
  error: string | null;
  busy: string | null;
  theme: Theme;

  tables: TableMeta[];
  activeTableId: number | null;
  columns: Column[];
  view: ViewQuery;

  total: number;
  pages: Record<number, Page>;
  /** Bumped whenever cached pages become stale (view change, row insert/delete...). */
  version: number;
  loading: boolean;

  selection: Selection | null;
  editing: Editing | null;
  confirm: ConfirmRequest | null;
  filterOpen: boolean;
  panel: PanelTarget | null;
  /** File cell currently under an OS drag-and-drop. */
  dropTarget: CellPos | null;

  init(): Promise<void>;
  openTable(id: number): Promise<void>;
  createTable(name?: string): Promise<void>;
  renameTable(id: number, name: string): Promise<void>;
  deleteTable(id: number): Promise<void>;

  rowAt(index: number): Row | undefined;
  ensureRange(start: number, end: number): void;
  refresh(): void;

  setCells(updates: { row: number; columnId: number; value: CellValue }[]): Promise<void>;
  pasteText(updates: { row: number; columnId: number; text: string }[]): Promise<void>;
  clearRange(range: Range): void;
  addRow(anchorIndex?: number, above?: boolean): Promise<void>;
  duplicateRow(index: number): Promise<void>;
  deleteRows(indices: number[]): Promise<void>;

  addColumn(name: string, kind: ColumnKind, index?: number): Promise<Column | null>;
  updateColumn(id: number, patch: ColumnPatch): Promise<void>;
  changeColumnKind(id: number, kind: ColumnKind): Promise<void>;
  moveColumn(id: number, index: number): Promise<void>;
  deleteColumn(id: number): Promise<void>;

  setView(patch: Partial<ViewQuery>): void;

  selectCell(row: number, col: number, extend?: boolean): void;
  selectRows(from: number, to: number): void;
  selectAll(): void;
  moveFocus(dr: number, dc: number, extend?: boolean, jump?: boolean): void;
  setSelection(sel: Selection | null): void;
  startEditing(seed?: string): void;
  stopEditing(): void;

  /** Opens the side panel for a description or attachment cell (by row / column index). */
  openPanel(row: number, col: number, options?: PanelOptions): void;
  showPanelFile(fileIndex: number): void;
  closePanel(): void;
  findRowIndex(rowId: number): number;
  updateCellById(rowId: number, columnId: number, value: CellValue): Promise<void>;

  /** Attaches a file to a cell, replacing its current one (a cell holds one). */
  importFile(row: number, columnId: number, path: string): Promise<void>;
  pickFile(row: number, columnId: number): Promise<void>;
  removeAttachment(rowId: number, columnId: number, attachmentId: string): void;
  attachmentsAt(rowId: number, columnId: number): Attachment[];
  setDropTarget(pos: CellPos | null): void;

  setFilterOpen(open: boolean): void;
  requestConfirm(req: ConfirmRequest): void;
  closeConfirm(): void;
  toggleTheme(): void;
  reportError(e: unknown): void;
  clearError(): void;
}

// Fetch bookkeeping lives outside the store: it never needs to re-render anything.
const inflight = new Set<string>();
let lastRange: [number, number] = [0, PAGE_SIZE - 1];
let saveViewTimer: ReturnType<typeof setTimeout> | undefined;
/** Latest updateColumn request per column; older responses must not win. */
const columnUpdateSeq = new Map<number, number>();
let initStarted = false;

function storageGet(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function initialTheme(): Theme {
  const saved = storageGet("gridbase:theme");
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

const emptyView = (): ViewQuery => ({ sorts: [], filters: [], search: "" });

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n));
}

export const useGrid = create<GridState>((set, get) => {
  /** Replace rows (by index) in the page cache without refetching. */
  function patchRows(edits: Map<number, (row: Row) => Row>) {
    set((s) => {
      const pages = { ...s.pages };
      for (const [index, edit] of edits) {
        const p = Math.floor(index / PAGE_SIZE);
        const page = pages[p];
        const row = page?.rows[index % PAGE_SIZE];
        if (!page || !row) continue;
        if (pages[p] === s.pages[p]) pages[p] = { ...page, rows: page.rows.slice() };
        pages[p].rows[index % PAGE_SIZE] = edit(row);
      }
      return { pages };
    });
  }

  function fetchPage(page: number) {
    const { activeTableId: tableId, version, view } = get();
    if (tableId == null) return;
    const key = `${tableId}:${version}:${page}`;
    if (inflight.has(key)) return;
    inflight.add(key);
    set({ loading: true });
    api
      .queryRows(tableId, view, page * PAGE_SIZE, PAGE_SIZE)
      .then((res) => {
        const s = get();
        if (s.version !== version || s.activeTableId !== tableId) return;
        set({ total: res.total, pages: { ...s.pages, [page]: { version, rows: res.rows } } });
      })
      .catch((e) => get().reportError(e))
      .finally(() => {
        inflight.delete(key);
        if (![...inflight].some((k) => k.startsWith(`${tableId}:`))) set({ loading: false });
      });
  }

  function scheduleSaveView() {
    const { activeTableId: tableId, view } = get();
    if (tableId == null) return;
    clearTimeout(saveViewTimer);
    saveViewTimer = setTimeout(() => {
      api.saveView(tableId, view).catch((e) => get().reportError(e));
      set((s) => ({
        tables: s.tables.map((t) =>
          t.id === tableId ? { ...t, view: { ...view, search: "" } } : t,
        ),
      }));
    }, 300);
  }

  /** Is the current view the plain insertion order (so row indices are predictable)? */
  function isPlainView() {
    const { view } = get();
    return view.sorts.length === 0 && view.filters.length === 0 && !view.search.trim();
  }

  return {
    ready: false,
    error: null,
    busy: null,
    theme: (() => {
      const t = initialTheme();
      applyTheme(t);
      return t;
    })(),

    tables: [],
    activeTableId: null,
    columns: [],
    view: emptyView(),

    total: 0,
    pages: {},
    version: 0,
    loading: false,

    selection: null,
    editing: null,
    confirm: null,
    filterOpen: false,
    panel: null,
    dropTarget: null,

    async init() {
      if (initStarted) return;
      initStarted = true;
      try {
        const [tables, root] = await Promise.all([api.listTables(), api.attachmentsRoot()]);
        setAttachmentsRoot(root);
        set({ tables, ready: true });
        const last = Number(storageGet("gridbase:lastTable"));
        const target = tables.find((t) => t.id === last) ?? tables[0];
        if (target) await get().openTable(target.id);
      } catch (e) {
        set({ ready: true });
        get().reportError(e);
      }
    },

    async openTable(id) {
      const table = get().tables.find((t) => t.id === id);
      if (!table) return;
      storageSet("gridbase:lastTable", String(id));
      set((s) => ({
        activeTableId: id,
        columns: [],
        view: { ...emptyView(), ...table.view, search: "" },
        total: 0,
        pages: {},
        version: s.version + 1,
        selection: null,
        editing: null,
        filterOpen: false,
        panel: null,
        dropTarget: null,
      }));
      lastRange = [0, PAGE_SIZE - 1];
      try {
        const columns = await api.listColumns(id);
        if (get().activeTableId !== id) return;
        set({ columns });
        fetchPage(0);
      } catch (e) {
        get().reportError(e);
      }
    },

    async createTable(name = "Untitled") {
      try {
        const table = await api.createTable(name);
        set((s) => ({ tables: [...s.tables, table] }));
        await get().openTable(table.id);
      } catch (e) {
        get().reportError(e);
      }
    },

    async renameTable(id, name) {
      const trimmed = name.trim() || "Untitled";
      set((s) => ({ tables: s.tables.map((t) => (t.id === id ? { ...t, name: trimmed } : t)) }));
      await api.renameTable(id, trimmed).catch((e) => get().reportError(e));
    },

    async deleteTable(id) {
      try {
        await api.deleteTable(id);
        const tables = get().tables.filter((t) => t.id !== id);
        set({ tables });
        if (get().activeTableId === id) {
          if (tables[0]) await get().openTable(tables[0].id);
          else set({ activeTableId: null, columns: [], total: 0, pages: {}, selection: null });
        }
      } catch (e) {
        get().reportError(e);
      }
    },

    rowAt(index) {
      return get().pages[Math.floor(index / PAGE_SIZE)]?.rows[index % PAGE_SIZE];
    },

    ensureRange(start, end) {
      lastRange = [start, end];
      const { pages, version } = get();
      const first = Math.floor(Math.max(0, start) / PAGE_SIZE);
      const last = Math.floor(Math.max(0, end) / PAGE_SIZE);
      for (let p = first; p <= last; p++) {
        if (pages[p]?.version !== version) fetchPage(p);
      }
    },

    refresh() {
      // Keep stale pages on screen until fresh ones arrive (no flicker).
      set((s) => ({ version: s.version + 1 }));
      get().ensureRange(...lastRange);
    },

    async setCells(updates) {
      const tableId = get().activeTableId;
      if (tableId == null) return;
      const payload = [];
      const edits = new Map<number, (row: Row) => Row>();
      for (const u of updates) {
        const row = get().rowAt(u.row);
        if (!row) continue;
        payload.push({ rowId: row.id, columnId: u.columnId, value: u.value });
        const prev = edits.get(u.row);
        edits.set(u.row, (r) => {
          const base = prev ? prev(r) : r;
          return { ...base, cells: { ...base.cells, [u.columnId]: u.value } };
        });
      }
      if (!payload.length) return;
      patchRows(edits);
      try {
        await api.updateCells(tableId, payload);
      } catch (e) {
        get().reportError(e);
        get().refresh();
      }
    },

    async pasteText(updates) {
      const tableId = get().activeTableId;
      if (tableId == null) return;
      const payload = updates.flatMap((u) => {
        const row = get().rowAt(u.row);
        return row ? [{ rowId: row.id, columnId: u.columnId, text: u.text }] : [];
      });
      if (!payload.length) return;
      try {
        const columns = await api.pasteText(tableId, payload);
        set({ columns });
        get().refresh();
      } catch (e) {
        get().reportError(e);
      }
    },

    clearRange(range) {
      const { columns } = get();
      const updates = [];
      for (let r = range.r0; r <= range.r1; r++) {
        for (let c = range.c0; c <= range.c1; c++) {
          const col = columns[c];
          if (col) updates.push({ row: r, columnId: col.id, value: emptyValue(col.kind) });
        }
      }
      void get().setCells(updates);
    },

    async addRow(anchorIndex, above = false) {
      const tableId = get().activeTableId;
      if (tableId == null) return;
      const anchor = anchorIndex != null ? get().rowAt(anchorIndex) : undefined;
      try {
        await api.createRow(tableId, anchor ? { rowId: anchor.id, above } : undefined);
        const plain = isPlainView();
        const total = get().total;
        get().refresh();
        if (plain) {
          const index = anchorIndex == null ? total : above ? anchorIndex : anchorIndex + 1;
          set({ total: total + 1 });
          get().selectCell(index, 0);
        }
      } catch (e) {
        get().reportError(e);
      }
    },

    async duplicateRow(index) {
      const tableId = get().activeTableId;
      const row = get().rowAt(index);
      if (tableId == null || !row) return;
      try {
        await api.duplicateRow(tableId, row.id);
        get().refresh();
      } catch (e) {
        get().reportError(e);
      }
    },

    async deleteRows(indices) {
      const tableId = get().activeTableId;
      if (tableId == null) return;
      const ids = indices.map((i) => get().rowAt(i)?.id).filter((id): id is number => id != null);
      if (!ids.length) return;
      try {
        await api.deleteRows(tableId, ids);
        const panel = get().panel;
        set({
          selection: null,
          editing: null,
          panel: panel && ids.includes(panel.rowId) ? null : panel,
        });
        get().refresh();
      } catch (e) {
        get().reportError(e);
      }
    },

    async addColumn(name, kind, index) {
      const tableId = get().activeTableId;
      if (tableId == null) return null;
      try {
        const col = await api.createColumn(tableId, name, kind, index);
        set({ columns: await api.listColumns(tableId) });
        get().refresh();
        return col;
      } catch (e) {
        get().reportError(e);
        return null;
      }
    },

    async updateColumn(id, patch) {
      const seq = (columnUpdateSeq.get(id) ?? 0) + 1;
      columnUpdateSeq.set(id, seq);
      set((s) => ({ columns: s.columns.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
      try {
        const col = await api.updateColumn(id, patch);
        // A newer optimistic update may have landed meanwhile; keep it.
        if (columnUpdateSeq.get(id) !== seq) return;
        set((s) => ({ columns: s.columns.map((c) => (c.id === id ? col : c)) }));
      } catch (e) {
        get().reportError(e);
      }
    },

    async changeColumnKind(id, kind) {
      const tableId = get().activeTableId;
      if (tableId == null) return;
      set((s) => ({
        busy: "Converting…",
        editing: null,
        panel: s.panel?.columnId === id ? null : s.panel,
      }));
      try {
        await api.changeColumnKind(id, kind);
        set({ columns: await api.listColumns(tableId) });
        const { view } = get();
        // Filter operators differ per kind, so drop filters on the converted column.
        if (view.filters.some((f) => f.columnId === id)) {
          get().setView({ filters: view.filters.filter((f) => f.columnId !== id) });
        } else {
          get().refresh();
        }
      } catch (e) {
        get().reportError(e);
      } finally {
        set({ busy: null });
      }
    },

    async moveColumn(id, index) {
      const cols = get().columns.slice();
      const from = cols.findIndex((c) => c.id === id);
      if (from < 0) return;
      const [col] = cols.splice(from, 1);
      cols.splice(index, 0, col);
      set({ columns: cols, selection: null });
      try {
        set({ columns: await api.moveColumn(id, index) });
      } catch (e) {
        get().reportError(e);
      }
    },

    async deleteColumn(id) {
      try {
        await api.deleteColumn(id);
        const { view } = get();
        set((s) => ({
          columns: s.columns.filter((c) => c.id !== id),
          selection: null,
          editing: null,
          panel: s.panel?.columnId === id ? null : s.panel,
        }));
        get().setView({
          sorts: view.sorts.filter((s) => s.columnId !== id),
          filters: view.filters.filter((f) => f.columnId !== id),
        });
      } catch (e) {
        get().reportError(e);
      }
    },

    setView(patch) {
      set((s) => ({ view: { ...s.view, ...patch }, editing: null }));
      get().refresh();
      if ("sorts" in patch || "filters" in patch) scheduleSaveView();
    },

    selectCell(row, col, extend = false) {
      const { selection, total, columns } = get();
      if (!total || !columns.length) return;
      const focus = { row: clamp(row, 0, total - 1), col: clamp(col, 0, columns.length - 1) };
      set({
        selection: { anchor: extend && selection ? selection.anchor : focus, focus },
        editing: null,
      });
      // While the side panel is open it follows the focused cell, if it can show it.
      const { panel } = get();
      const column = columns[focus.col];
      const data = get().rowAt(focus.row);
      if (panel && !extend && column && opensInPanel(column.kind) && data) {
        if (panel.rowId !== data.id || panel.columnId !== column.id) {
          set({ panel: { rowId: data.id, columnId: column.id } });
        }
      }
    },

    selectRows(from, to) {
      const { columns } = get();
      if (!columns.length) return;
      set({
        selection: { anchor: { row: from, col: 0 }, focus: { row: to, col: columns.length - 1 } },
        editing: null,
      });
    },

    selectAll() {
      const { total, columns } = get();
      if (!total || !columns.length) return;
      set({
        selection: { anchor: { row: 0, col: 0 }, focus: { row: total - 1, col: columns.length - 1 } },
        editing: null,
      });
    },

    moveFocus(dr, dc, extend = false, jump = false) {
      const { selection, total, columns } = get();
      if (!total || !columns.length) return;
      const cur = selection?.focus ?? { row: 0, col: 0 };
      const row = jump && dr ? (dr < 0 ? 0 : total - 1) : cur.row + dr;
      const col = jump && dc ? (dc < 0 ? 0 : columns.length - 1) : cur.col + dc;
      get().selectCell(row, col, extend);
    },

    setSelection(selection) {
      set({ selection });
    },

    startEditing(seed) {
      const { selection, columns } = get();
      if (!selection) return;
      const { row, col } = selection.focus;
      const column = columns[col];
      const data = get().rowAt(row);
      if (!column || !data) return;
      set({ selection: { anchor: selection.focus, focus: selection.focus } });
      if (column.kind === "checkbox") {
        void get().setCells([{ row, columnId: column.id, value: !data.cells[column.id] }]);
        return;
      }
      if (column.kind === "description") {
        // Typing into a description appends to it rather than replacing a long text.
        const stored = data.cells[column.id];
        get().openPanel(row, col, {
          seed: seed === undefined ? undefined : (typeof stored === "string" ? stored : "") + seed,
          autoFocus: true,
        });
        return;
      }
      if (column.kind === "file") {
        get().openPanel(row, col, { autoFocus: true });
        return;
      }
      set({ editing: { row, col, seed } });
    },

    stopEditing() {
      set({ editing: null });
    },

    openPanel(row, col, options) {
      const column = get().columns[col];
      const data = get().rowAt(row);
      if (!column || !opensInPanel(column.kind) || !data) return;
      set({
        editing: null,
        selection: { anchor: { row, col }, focus: { row, col } },
        panel: { rowId: data.id, columnId: column.id, ...options },
      });
    },

    showPanelFile(fileIndex) {
      const { panel } = get();
      if (panel) set({ panel: { ...panel, fileIndex, autoFocus: false } });
    },

    closePanel() {
      set({ panel: null });
    },

    findRowIndex(rowId) {
      for (const [p, page] of Object.entries(get().pages)) {
        const i = page.rows.findIndex((r) => r.id === rowId);
        if (i >= 0) return Number(p) * PAGE_SIZE + i;
      }
      return -1;
    },

    async updateCellById(rowId, columnId, value) {
      const tableId = get().activeTableId;
      if (tableId == null) return;
      const index = get().findRowIndex(rowId);
      if (index >= 0) {
        patchRows(new Map([[index, (r: Row) => ({ ...r, cells: { ...r.cells, [columnId]: value } })]]));
      }
      try {
        await api.updateCells(tableId, [{ rowId, columnId, value }]);
      } catch (e) {
        get().reportError(e);
        get().refresh();
      }
    },

    async importFile(row, columnId, path) {
      const tableId = get().activeTableId;
      const data = get().rowAt(row);
      if (tableId == null || !data) return;
      const label = "Adding image…";
      // Only show the overlay if copying takes a noticeable while.
      const slow = setTimeout(() => set({ busy: label }), 250);
      try {
        const file = await api.importAttachment(tableId, data.id, columnId, path);
        const index = get().findRowIndex(data.id);
        if (index >= 0) {
          patchRows(new Map([[index, (r: Row) => ({ ...r, cells: { ...r.cells, [columnId]: [file] } })]]));
        }
      } catch (e) {
        get().reportError(e);
      } finally {
        clearTimeout(slow);
        if (get().busy === label) set({ busy: null });
      }
    },

    async pickFile(row, columnId) {
      try {
        const replacing = get().attachmentsAt(get().rowAt(row)?.id ?? -1, columnId).length > 0;
        const picked = await openFileDialog({
          multiple: false,
          title: replacing ? "Replace image" : "Add image",
          filters: [{ name: "Images", extensions: IMAGE_EXTENSIONS }],
        });
        if (!picked) return;
        await get().importFile(row, columnId, picked);
      } catch (e) {
        get().reportError(e);
      }
    },

    removeAttachment(rowId, columnId, attachmentId) {
      // The backend deletes the file once no cell (e.g. a duplicated row)
      // references it any more.
      const files = get().attachmentsAt(rowId, columnId).filter((a) => a.id !== attachmentId);
      void get().updateCellById(rowId, columnId, files);
    },

    attachmentsAt(rowId, columnId) {
      const index = get().findRowIndex(rowId);
      const v = index >= 0 ? get().rowAt(index)?.cells[columnId] : null;
      return Array.isArray(v) ? (v as Attachment[]) : NO_FILES;
    },

    setDropTarget(dropTarget) {
      const cur = get().dropTarget;
      if (cur?.row === dropTarget?.row && cur?.col === dropTarget?.col) return;
      set({ dropTarget });
    },

    setFilterOpen(filterOpen) {
      set({ filterOpen });
    },

    requestConfirm(confirm) {
      set({ confirm });
    },

    closeConfirm() {
      set({ confirm: null });
    },

    toggleTheme() {
      const theme = get().theme === "dark" ? "light" : "dark";
      applyTheme(theme);
      storageSet("gridbase:theme", theme);
      set({ theme });
    },

    reportError(e) {
      console.error(e);
      set({ error: e instanceof Error ? e.message : String(e) });
    },

    clearError() {
      set({ error: null });
    },
  };
});

// Vite HMR re-runs this module, which creates a fresh, empty store. Carry the
// previous store's data over (actions come from the new code) so editing this
// file doesn't drop the open table or strand the app on its loading screen.
// The previous store is found via globalThis because `hot.dispose` only fires
// for self-accepting modules, and this one is accepted by its importers.
if (import.meta.hot) {
  const g = globalThis as { __gridbaseStore?: typeof useGrid };
  const prev = g.__gridbaseStore?.getState();
  if (prev) {
    useGrid.setState(
      Object.fromEntries(Object.entries(prev).filter(([, v]) => typeof v !== "function")),
    );
  }
  g.__gridbaseStore = useGrid;
}
