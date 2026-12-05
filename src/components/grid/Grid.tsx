import { useEffect, useMemo, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type CellContext,
  type ColumnDef,
  type ColumnSizingState,
  type SortingState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { ArrowDownToLine, ArrowUpToLine, CopyPlus, LoaderCircle, Plus, Rows3, Trash } from "lucide-react";
import { SEARCH_INPUT_ID } from "@/components/Toolbar";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { filterIsApplied, formatNumber, valueToText } from "@/lib/columns";
import { focusGrid, registerFocusSink } from "@/lib/gridFocus";
import type { Column, Row, ViewQuery } from "@/lib/types";
import { parseTsv, toTsv } from "@/lib/tsv";
import { cn } from "@/lib/utils";
import { selectionRange, useGrid, type Range } from "@/store/useGrid";
import { GridCell } from "./GridCell";
import { AddColumnButton, HeaderCell } from "./HeaderCell";

const ROW_H = 34;
const HEADER_H = 32;
const GUTTER_W = 64;
const ADD_COL_W = 132;
const STATUS_H = 32;

interface GridRow {
  index: number;
  row: Row | undefined;
}

interface GridColumnMeta {
  column: Column;
  index: number;
}

// flexRender treats a column's `cell` function as a component type, so it must
// be one stable function: a fresh closure per render would remount every cell
// (and any open editor in it) whenever the columns change.
function CellRenderer({ row, column }: CellContext<GridRow, unknown>) {
  const meta = column.columnDef.meta as GridColumnMeta;
  return (
    <GridCell
      column={meta.column}
      colIndex={meta.index}
      rowIndex={row.original.index}
      row={row.original.row}
    />
  );
}

let draggingRows = false;
if (typeof window !== "undefined") {
  window.addEventListener("mouseup", () => (draggingRows = false));
}

function rangeToTsv(range: Range) {
  const s = useGrid.getState();
  const out: string[][] = [];
  for (let r = range.r0; r <= range.r1; r++) {
    const row = s.rowAt(r);
    const line: string[] = [];
    for (let c = range.c0; c <= range.c1; c++) {
      const col = s.columns[c];
      line.push(col ? valueToText(col, row?.cells[col.id] ?? null) : "");
    }
    out.push(line);
  }
  return toTsv(out);
}

const NAV: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

export function Grid() {
  const columns = useGrid((s) => s.columns);
  const total = useGrid((s) => s.total);
  const pages = useGrid((s) => s.pages);
  const version = useGrid((s) => s.version);
  const sorts = useGrid((s) => s.view.sorts);
  const loading = useGrid((s) => s.loading);
  const focus = useGrid((s) => s.selection?.focus);
  const editingRow = useGrid((s) => s.editing?.row ?? -1);
  const rowAt = useGrid((s) => s.rowAt);
  // Has any page for the current query arrived? Until then `total` may be stale
  // (or the initial 0), so no empty state is shown. Any page will do: after a
  // view change only the pages in view are refetched, which may not include 0.
  const settled = useGrid((s) => Object.values(s.pages).some((p) => p.version === s.version));
  const hasAnyPage = useGrid((s) => Object.keys(s.pages).length > 0);
  const narrowed = useGrid((s) => isNarrowed(s.columns, s.view));
  const emptyKind: EmptyKind | null =
    settled && total === 0 && columns.length > 0 ? (narrowed ? "no-match" : "empty") : null;
  const initialLoading = loading && !hasAnyPage && columns.length > 0;

  const scrollRef = useRef<HTMLDivElement>(null);
  const sinkRef = useRef<HTMLTextAreaElement>(null);
  const [contextRow, setContextRow] = useState<number | null>(null);

  useEffect(() => {
    registerFocusSink(sinkRef.current);
    return () => registerFocusSink(null);
  }, []);

  // Files dragged in from the OS arrive as Tauri webview events carrying real
  // paths (DOM drop events don't expose paths). Hit-test the position to find
  // the file cell underneath.
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    const fileCellAt = (x: number, y: number) => {
      const dpr = window.devicePixelRatio || 1;
      const el = document.elementFromPoint(x / dpr, y / dpr);
      if (el?.closest("[data-file-panel]")) {
        // Dropping on the side panel targets the cell it shows.
        const { panel, columns, findRowIndex } = useGrid.getState();
        const row = panel ? findRowIndex(panel.rowId) : -1;
        const col = columns.findIndex((c) => c.id === panel?.columnId);
        return row >= 0 && col >= 0 ? { row, col } : null;
      }
      const rowEl = el?.closest("[data-row-index]");
      const colEl = el?.closest("[data-col]");
      if (!rowEl || !colEl) return null;
      const s = useGrid.getState();
      const row = Number(rowEl.getAttribute("data-row-index"));
      const col = Number(colEl.getAttribute("data-col"));
      return s.columns[col]?.kind === "file" && s.rowAt(row) ? { row, col } : null;
    };
    try {
      getCurrentWebview()
        .onDragDropEvent(({ payload }) => {
          const s = useGrid.getState();
          if (payload.type === "leave") return s.setDropTarget(null);
          const target = fileCellAt(payload.position.x, payload.position.y);
          if (payload.type !== "drop") return s.setDropTarget(target);
          s.setDropTarget(null);
          if (target && payload.paths.length > 1) {
            s.reportError("An attachment cell holds one file. Drop a single file.");
          } else if (target && payload.paths.length) {
            s.selectCell(target.row, target.col);
            void s.importFile(target.row, s.columns[target.col].id, payload.paths[0]);
          } else if (payload.paths.length) {
            s.reportError("Drop a file onto a cell in an “Attachment” column to attach it.");
          }
        })
        .then((fn) => (disposed ? fn() : (unlisten = fn)))
        .catch(() => {});
    } catch {
      // Not running inside Tauri.
    }
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // ---- rows (virtualized, fetched page by page)

  const virtualizer = useVirtualizer({
    count: total,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_H,
    overscan: 15,
    scrollMargin: HEADER_H,
    scrollPaddingStart: HEADER_H,
  });
  const items = virtualizer.getVirtualItems();
  const firstIndex = items[0]?.index ?? 0;
  const lastIndex = items.length ? items[items.length - 1].index : 0;

  useEffect(() => {
    if (total > 0) useGrid.getState().ensureRange(firstIndex, lastIndex);
  }, [firstIndex, lastIndex, version, total]);

  const data = useMemo<GridRow[]>(
    () => items.map((it) => ({ index: it.index, row: rowAt(it.index) })),
    // `pages` is what rowAt reads from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, pages, rowAt],
  );

  // ---- columns (TanStack Table owns sizing + sort state)

  const columnDefs = useMemo<ColumnDef<GridRow>[]>(
    () =>
      columns.map((c, i) => ({
        id: String(c.id),
        size: c.width,
        minSize: 70,
        maxSize: 1200,
        meta: { column: c, index: i } satisfies GridColumnMeta,
        cell: CellRenderer,
      })),
    [columns],
  );

  const [sizing, setSizing] = useState<ColumnSizingState>({});
  // Persisted widths come back through `columns`; drop local overrides then.
  useEffect(() => setSizing({}), [columns]);

  const sorting = useMemo<SortingState>(
    () => sorts.map((s) => ({ id: String(s.columnId), desc: s.desc })),
    [sorts],
  );

  const table = useReactTable({
    data,
    columns: columnDefs,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (r) => String(r.index),
    state: { columnSizing: sizing, sorting },
    onColumnSizingChange: setSizing,
    columnResizeMode: "onChange",
    manualSorting: true,
    enableMultiSort: true,
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(sorting) : updater;
      useGrid.getState().setView({
        sorts: next.map((s) => ({ columnId: Number(s.id), desc: s.desc })),
      });
    },
  });

  // Persist a column's width once the user finishes dragging its edge.
  const resizing = table.getState().columnSizingInfo.isResizingColumn;
  const prevResizing = useRef<string | false>(false);
  useEffect(() => {
    const prev = prevResizing.current;
    prevResizing.current = resizing;
    if (prev && !resizing) {
      const width = table.getColumn(prev)?.getSize();
      if (width) void useGrid.getState().updateColumn(Number(prev), { width: Math.round(width) });
    }
  }, [resizing, table]);

  const leafColumns = table.getVisibleLeafColumns();
  const dataWidth = table.getTotalSize();
  const totalWidth = GUTTER_W + dataWidth + ADD_COL_W;

  // ---- keep the focused cell in view

  useEffect(() => {
    if (!focus) return;
    virtualizer.scrollToIndex(focus.row, { align: "auto" });
    const el = scrollRef.current;
    if (!el) return;
    let left = GUTTER_W;
    for (let i = 0; i < focus.col; i++) left += leafColumns[i]?.getSize() ?? 0;
    const right = left + (leafColumns[focus.col]?.getSize() ?? 0);
    if (left - GUTTER_W < el.scrollLeft) el.scrollLeft = left - GUTTER_W;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.row, focus?.col]);

  // ---- keyboard

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const s = useGrid.getState();
    if (s.editing || e.nativeEvent.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;

    const nav = NAV[key];
    if (nav) {
      e.preventDefault();
      s.moveFocus(nav[0], nav[1], e.shiftKey, mod);
      return;
    }
    const sel = s.selection;
    if (!sel) return;
    const range = selectionRange(sel);
    const pageRows = Math.max(1, Math.floor((scrollRef.current?.clientHeight ?? 400) / ROW_H) - 2);

    switch (key) {
      case "Tab":
        e.preventDefault();
        s.moveFocus(0, e.shiftKey ? -1 : 1);
        return;
      case "Enter":
        e.preventDefault();
        if (e.shiftKey) s.moveFocus(-1, 0);
        else s.startEditing();
        return;
      case "F2":
        e.preventDefault();
        s.startEditing();
        return;
      case "Escape":
        e.preventDefault();
        if (s.panel) {
          s.closePanel();
        } else if (range.r0 !== range.r1 || range.c0 !== range.c1) {
          s.setSelection({ anchor: sel.focus, focus: sel.focus });
        } else {
          s.setSelection(null);
        }
        return;
      case "Backspace":
      case "Delete":
        e.preventDefault();
        s.clearRange(range);
        return;
      case "Home":
      case "End":
        e.preventDefault();
        s.moveFocus(mod ? (key === "Home" ? -1 : 1) : 0, key === "Home" ? -1 : 1, e.shiftKey, true);
        return;
      case "PageUp":
      case "PageDown":
        e.preventDefault();
        s.moveFocus(key === "PageUp" ? -pageRows : pageRows, 0, e.shiftKey);
        return;
    }

    const lower = key.toLowerCase();
    if (mod && lower === "a") {
      e.preventDefault();
      s.selectAll();
      return;
    }
    if (mod && (lower === "c" || lower === "x")) {
      // Put the TSV in the sink and select it so the native copy has something
      // to copy; onCopy below also sets the clipboard data explicitly.
      const sink = sinkRef.current;
      if (sink) {
        sink.value = rangeToTsv(range);
        sink.select();
      }
      return;
    }
    if (mod || e.altKey) return;

    if (key.length === 1) {
      e.preventDefault();
      const col = s.columns[sel.focus.col];
      if (col?.kind === "checkbox") {
        if (key === " ") s.startEditing();
        return;
      }
      s.startEditing(key);
    }
  };

  const onCopy = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const sel = useGrid.getState().selection;
    if (!sel) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", rangeToTsv(selectionRange(sel)));
    const sink = e.currentTarget;
    setTimeout(() => (sink.value = ""), 0);
  };

  const onCut = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const s = useGrid.getState();
    if (!s.selection) return;
    onCopy(e);
    s.clearRange(selectionRange(s.selection));
  };

  const onPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const s = useGrid.getState();
    if (!s.selection || s.editing) return;
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    const grid = parseTsv(text);
    const range = selectionRange(s.selection);
    const updates: { row: number; columnId: number; text: string }[] = [];
    const single = grid.length === 1 && grid[0].length === 1;
    if (single) {
      // One value pasted over a range fills the whole range.
      for (let r = range.r0; r <= range.r1; r++)
        for (let c = range.c0; c <= range.c1; c++)
          updates.push({ row: r, columnId: s.columns[c].id, text: grid[0][0] });
    } else {
      grid.forEach((line, i) =>
        line.forEach((cell, j) => {
          const r = range.r0 + i;
          const col = s.columns[range.c0 + j];
          if (r < s.total && col) updates.push({ row: r, columnId: col.id, text: cell });
        }),
      );
      s.setSelection({
        anchor: { row: range.r0, col: range.c0 },
        focus: {
          row: Math.min(s.total - 1, range.r0 + grid.length - 1),
          col: Math.min(s.columns.length - 1, range.c0 + Math.max(...grid.map((l) => l.length)) - 1),
        },
      });
    }
    void s.pasteText(updates);
  };

  // ---- context menu

  const contextRows = (() => {
    if (contextRow == null) return [];
    const sel = useGrid.getState().selection;
    if (sel) {
      const r = selectionRange(sel);
      if (contextRow >= r.r0 && contextRow <= r.r1) {
        return Array.from({ length: r.r1 - r.r0 + 1 }, (_, i) => r.r0 + i);
      }
    }
    return [contextRow];
  })();

  const deleteContextRows = () => {
    const rows = contextRows;
    const s = useGrid.getState();
    if (rows.length > 1) {
      s.requestConfirm({
        title: `Delete ${rows.length.toLocaleString()} rows?`,
        description: "This can't be undone.",
        confirmLabel: "Delete rows",
        onConfirm: () => void s.deleteRows(rows),
      });
    } else {
      void s.deleteRows(rows);
    }
  };

  const tableRows = table.getRowModel().rows;
  const headers = table.getHeaderGroups()[0]?.headers ?? [];

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <textarea
        ref={sinkRef}
        aria-label="Grid keyboard input"
        className="pointer-events-none fixed top-0 left-0 size-px resize-none opacity-0"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onCopy={onCopy}
        onCut={onCut}
        onPaste={onPaste}
        onChange={() => {}}
      />
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto">
        <div style={{ width: totalWidth, minWidth: "100%" }}>
          {/* Header */}
          <div className="sticky top-0 z-20 flex bg-grid-header" style={{ height: HEADER_H, width: totalWidth, minWidth: "100%" }}>
            <button
              type="button"
              title="Select all"
              aria-label="Select all"
              className="sticky left-0 z-30 flex shrink-0 items-center justify-center border-r border-b border-grid-line bg-grid-header font-mono text-[11px] text-muted-foreground hover:bg-accent"
              style={{ width: GUTTER_W }}
              onMouseDown={(e) => {
                e.preventDefault();
                useGrid.getState().selectAll();
                focusGrid();
              }}
              onClick={(e) => {
                // Keyboard activation (Enter/Space); mouse clicks are handled on mousedown.
                if (e.detail !== 0) return;
                useGrid.getState().selectAll();
                focusGrid();
              }}
            >
              #
            </button>
            {headers.map((h, i) => (
              <HeaderCell key={h.id} header={h} column={columns[i]} index={i} count={columns.length} />
            ))}
            <AddColumnButton
              onAdded={() => {
                requestAnimationFrame(() => {
                  const el = scrollRef.current;
                  if (el) el.scrollLeft = el.scrollWidth;
                });
              }}
            />
            <div className="flex-1 border-b border-grid-line" />
          </div>

          {/* Body */}
          <ContextMenu onOpenChange={(open) => !open && setContextRow(null)}>
            <ContextMenuTrigger asChild>
              <div
                className="relative"
                style={{ height: virtualizer.getTotalSize() }}
                onContextMenu={(e) => {
                  const el = (e.target as HTMLElement).closest("[data-row-index]");
                  if (!el) return e.preventDefault();
                  setContextRow(Number(el.getAttribute("data-row-index")));
                }}
              >
                {tableRows.map((r, i) => {
                  const item = items[i];
                  if (!item) return null;
                  const index = item.index;
                  return (
                    <div
                      key={r.id}
                      data-row-index={index}
                      className="group/row absolute left-0 flex hover:bg-row-hover"
                      style={{
                        transform: `translateY(${item.start - HEADER_H}px)`,
                        height: ROW_H,
                        width: totalWidth,
                        // The editor overlays rows below, so lift its row.
                        zIndex: editingRow === index ? 10 : undefined,
                      }}
                    >
                      <RowGutter index={index} />
                      {r.getVisibleCells().map((cell) => (
                        <div key={cell.id} className="shrink-0" style={{ width: cell.column.getSize() }}>
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </ContextMenuTrigger>
            <ContextMenuContent className="w-52" onCloseAutoFocus={(e) => { e.preventDefault(); focusGrid(); }}>
              <ContextMenuItem onSelect={() => contextRow != null && void useGrid.getState().addRow(contextRow, true)}>
                <ArrowUpToLine />
                Insert row above
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => contextRow != null && void useGrid.getState().addRow(contextRow, false)}>
                <ArrowDownToLine />
                Insert row below
              </ContextMenuItem>
              <ContextMenuItem
                disabled={contextRows.length !== 1}
                onSelect={() => contextRow != null && void useGrid.getState().duplicateRow(contextRow)}
              >
                <CopyPlus />
                Duplicate row
              </ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem variant="destructive" onSelect={deleteContextRows}>
                <Trash />
                {contextRows.length > 1 ? `Delete ${contextRows.length.toLocaleString()} rows` : "Delete row"}
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>

          {/* New row (hidden in the empty states, which point to the toolbar's New) */}
          {!emptyKind && (
            <div className="flex" style={{ height: ROW_H, width: totalWidth }}>
              <button
                type="button"
                className="sticky left-0 flex items-center gap-1.5 px-4 text-sm text-muted-foreground hover:text-foreground"
                onClick={() => void useGrid.getState().addRow()}
              >
                <Plus className="size-4" />
                New row
              </button>
            </div>
          )}
        </div>

      </div>

      {/* Messages sit over the grid body but outside the scroller, so they stay
          centred however far the (empty) grid is scrolled sideways. */}
      {columns.length === 0 && settled ? (
        <Overlay>
          <p className="text-sm text-muted-foreground">
            This table has no properties yet. Use <span className="font-medium text-foreground">+ Add property</span>{" "}
            in the header to add one.
          </p>
        </Overlay>
      ) : emptyKind ? (
        <EmptyRows kind={emptyKind} />
      ) : initialLoading ? (
        <Overlay>
          <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
            Loading rows…
          </span>
        </Overlay>
      ) : null}
      {/* One persistent live region, so changes are announced reliably. */}
      <div role="status" className="sr-only">
        {columns.length === 0 && settled
          ? "This table has no properties yet."
          : emptyKind === "empty"
            ? "No rows yet."
            : emptyKind === "no-match"
              ? "No matching rows."
              : initialLoading
                ? "Loading rows…"
                : ""}
      </div>
      <StatusBar total={total} loading={loading} />
    </div>
  );
}

type EmptyKind = "empty" | "no-match";

/** Centred layer over the grid body (below the header, above the status bar). */
function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-grid-overlay
      className="pointer-events-none absolute inset-x-0 flex items-center justify-center p-6 text-center"
      style={{ top: HEADER_H, bottom: STATUS_H }}
    >
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}

/** Does the view hide rows? Filters without a usable value are skipped by the backend. */
function isNarrowed(columns: Column[], view: ViewQuery) {
  if (view.search.trim()) return true;
  return view.filters.some((f) => filterIsApplied(columns.find((c) => c.id === f.columnId), f));
}

function EmptyRows({ kind }: { kind: EmptyKind }) {
  const search = useGrid((s) => s.view.search.trim());
  const filterCount = useGrid(
    (s) => s.view.filters.filter((f) => filterIsApplied(s.columns.find((c) => c.id === f.columnId), f)).length,
  );
  const tableName = useGrid((s) => s.tables.find((t) => t.id === s.activeTableId)?.name ?? "this table");
  const setView = useGrid((s) => s.setView);

  let title: string;
  let body: React.ReactNode;
  let action: { label: string; run: () => void } | null = null;
  if (kind === "empty") {
    title = "No rows yet";
    body = (
      <>
        Click <span className="font-medium text-foreground">+ New</span> in the toolbar to add your first row to{" "}
        <span className="font-mono text-[11px] text-foreground">{tableName}</span>.
      </>
    );
  } else {
    title = "No matching rows";
    const what = search && filterCount ? "search or active filters" : search ? "search" : "active filters";
    body = `Try adjusting your ${what}.`;
    action = {
      label: search && filterCount ? "Clear search and filters" : search ? "Clear search" : "Clear filters",
      run: () => {
        // The button unmounts once rows show, so hand focus to the search box first.
        document.getElementById(SEARCH_INPUT_ID)?.focus();
        setView(search && filterCount ? { search: "", filters: [] } : search ? { search: "" } : { filters: [] });
      },
    };
  }

  return (
    <Overlay>
      <div data-empty-state={kind} className="flex max-w-xs flex-col items-center gap-2">
        <div className="mb-1 flex size-9 items-center justify-center rounded-md border bg-muted text-muted-foreground">
          <Rows3 aria-hidden className="size-[18px]" />
        </div>
        <p className="text-sm font-semibold tracking-tight">{title}</p>
        <p className="text-xs text-muted-foreground">{body}</p>
        {action && (
          <Button variant="outline" size="sm" className="mt-1 h-7 px-3 text-xs shadow-none" onClick={action.run}>
            {action.label}
          </Button>
        )}
      </div>
    </Overlay>
  );
}

function RowGutter({ index }: { index: number }) {
  const selected = useGrid((s) => {
    if (!s.selection) return false;
    const r = selectionRange(s.selection);
    return index >= r.r0 && index <= r.r1;
  });
  return (
    <div
      className={cn(
        "sticky left-0 z-[5] flex shrink-0 cursor-default items-center justify-end border-r border-b border-grid-line bg-background pr-3 text-[11px] text-muted-foreground tabular-nums",
        selected && "text-foreground",
      )}
      style={{ width: GUTTER_W }}
      onMouseDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const s = useGrid.getState();
        if (e.shiftKey && s.selection) s.selectRows(s.selection.anchor.row, index);
        else s.selectRows(index, index);
        draggingRows = true;
        focusGrid();
      }}
      onMouseEnter={() => {
        const s = useGrid.getState();
        if (draggingRows && s.selection) s.selectRows(s.selection.anchor.row, index);
      }}
    >
      {selected && <span className="absolute inset-0 bg-cell-selected/10" />}
      <span className="relative">{(index + 1).toLocaleString()}</span>
    </div>
  );
}

function StatusBar({ total, loading }: { total: number; loading: boolean }) {
  // Selector returns a primitive so zustand can compare it cheaply.
  const key = useGrid((s) => {
    if (!s.selection) return "";
    const r = selectionRange(s.selection);
    const cells = (r.r1 - r.r0 + 1) * (r.c1 - r.c0 + 1);
    if (cells <= 1) return "";
    let sum = 0;
    let count = 0;
    for (let c = r.c0; c <= r.c1; c++) {
      const col = s.columns[c];
      if (col?.kind !== "number") continue;
      for (let row = r.r0; row <= r.r1; row++) {
        const v = s.rowAt(row)?.cells[col.id];
        if (typeof v === "number") {
          sum += v;
          count++;
        }
      }
    }
    return `${cells}|${sum}|${count}`;
  });
  const summary = key
    ? (([cells, sum, count]) => ({ cells, sum, count }))(key.split("|").map(Number))
    : null;

  return (
    <div className="flex shrink-0 items-center gap-4 border-t px-4 text-xs text-muted-foreground" style={{ height: STATUS_H }}>
      <span>{total.toLocaleString()} {total === 1 ? "row" : "rows"}</span>
      {loading && <LoaderCircle className="size-3.5 animate-spin" />}
      {summary && (
        <span className="ml-auto flex gap-4 tabular-nums">
          <span>{summary.cells.toLocaleString()} cells</span>
          {summary.count > 0 && (
            <>
              <span>Sum {formatNumber(summary.sum)}</span>
              <span>Avg {formatNumber(summary.sum / summary.count)}</span>
            </>
          )}
        </span>
      )}
    </div>
  );
}
