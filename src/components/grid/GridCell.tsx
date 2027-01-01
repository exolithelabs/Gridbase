import { memo } from "react";
import { plainText } from "@/lib/markdown";
import { Check, ExternalLink, PanelRightOpen } from "lucide-react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { emptyValue, formatDate, formatNumber, optionById, valueToText } from "@/lib/columns";
import { focusGrid } from "@/lib/gridFocus";
import type { Attachment, CellValue, Column, Row } from "@/lib/types";
import { cn } from "@/lib/utils";
import { selectionRange, useGrid, type Selection } from "@/store/useGrid";
import { DatePicker } from "./DatePicker";
import { FileCellDisplay } from "./FileCell";
import { OptionBadge } from "./OptionBadge";
import { OptionPicker } from "./OptionPicker";
import { TextEditor, type Move } from "./TextEditor";

// Drag-to-select state, shared by all cells.
let dragging = false;
if (typeof window !== "undefined") {
  window.addEventListener("mouseup", () => (dragging = false));
}

/** 0: not selected, 1: inside a multi-cell range, 2: the focused cell. */
function cellState(sel: Selection | null, row: number, col: number): 0 | 1 | 2 {
  if (!sel) return 0;
  if (sel.focus.row === row && sel.focus.col === col) return 2;
  const r = selectionRange(sel);
  return row >= r.r0 && row <= r.r1 && col >= r.c0 && col <= r.c1 ? 1 : 0;
}

function sameValue(a: CellValue, b: CellValue) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function normalizeUrl(url: string) {
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

function asFiles(value: CellValue): Attachment[] {
  return Array.isArray(value) ? (value as Attachment[]) : [];
}

/** Hover button; GridCell's mouse handler acts on `data-open-panel`. */
function OpenPanelButton({ className = "ml-auto" }: { className?: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      data-open-panel
      title="Open in side panel"
      className={cn(
        "hidden shrink-0 items-center gap-1 rounded border bg-background px-1 py-0.5 text-[11px] text-muted-foreground shadow-xs group-hover/cell:flex hover:text-foreground",
        className,
      )}
    >
      <PanelRightOpen className="size-3" />
      Open
    </button>
  );
}

function CellDisplay({ column, value }: { column: Column; value: CellValue }) {
  switch (column.kind) {
    case "file":
      return (
        <>
          <FileCellDisplay files={asFiles(value)} />
          {/* Empty cells already push their add button to the right edge. */}
          <OpenPanelButton className={asFiles(value).length ? "ml-auto" : ""} />
        </>
      );
    case "number":
      return (
        <span className="ml-auto truncate tabular-nums">
          {typeof value === "number" ? formatNumber(value) : ""}
        </span>
      );
    case "checkbox":
      return (
        <span
          data-toggle
          className={cn(
            "flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border transition-colors",
            value
              ? "border-sky-500 bg-sky-500 text-white"
              : "border-muted-foreground/40 bg-background hover:bg-accent",
          )}
        >
          {value ? <Check className="size-3" strokeWidth={3} /> : null}
        </span>
      );
    case "select": {
      const opt = typeof value === "string" ? optionById(column, value) : undefined;
      return opt ? <OptionBadge option={opt} /> : null;
    }
    case "multi_select":
      return (
        <span className="flex min-w-0 gap-1 overflow-hidden">
          {(Array.isArray(value) ? (value as string[]) : []).map((id) => {
            const opt = optionById(column, id);
            return opt ? <OptionBadge key={id} option={opt} /> : null;
          })}
        </span>
      );
    case "date":
      return <span className="truncate">{typeof value === "string" ? formatDate(value) : ""}</span>;
    case "url":
      return typeof value === "string" && value ? (
        <>
          <span className="truncate underline decoration-muted-foreground/40 underline-offset-2">
            {value}
          </span>
          <button
            type="button"
            tabIndex={-1}
            data-open-url
            title="Open link"
            className="ml-auto hidden shrink-0 rounded border bg-background p-0.5 text-muted-foreground shadow-xs group-hover/cell:block hover:text-foreground"
          >
            <ExternalLink className="size-3" />
          </button>
        </>
      ) : null;
    case "description":
      return (
        <>
          {/* One line, without the Markdown symbols. */}
          <span className="truncate">{typeof value === "string" ? plainText(value).replace(/\s+/g, " ").trim() : ""}</span>
          <OpenPanelButton />
        </>
      );
    default:
      return <span className="truncate">{typeof value === "string" ? value : ""}</span>;
  }
}

function CellEditor({
  column,
  value,
  rowIndex,
  seed,
}: {
  column: Column;
  value: CellValue;
  rowIndex: number;
  seed?: string;
}) {
  const close = (move: Move = null) => {
    const s = useGrid.getState();
    s.stopEditing();
    if (move === "down") s.moveFocus(1, 0);
    if (move === "up") s.moveFocus(-1, 0);
    if (move === "right") s.moveFocus(0, 1);
    if (move === "left") s.moveFocus(0, -1);
    focusGrid();
  };
  const write = (v: CellValue) => {
    if (!sameValue(v, value)) {
      void useGrid.getState().setCells([{ row: rowIndex, columnId: column.id, value: v }]);
    }
  };

  if (column.kind === "text" || column.kind === "url" || column.kind === "number") {
    return (
      <TextEditor
        column={column}
        initial={seed ?? valueToText(column, value)}
        onCommit={(v, move) => {
          write(v);
          close(move);
        }}
        onCancel={() => close()}
      />
    );
  }

  return (
    <Popover open onOpenChange={(open) => !open && close()}>
      <PopoverAnchor asChild>
        <div className="pointer-events-none absolute inset-0" />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        sideOffset={2}
        className="w-auto p-0"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          focusGrid();
        }}
      >
        {column.kind === "date" ? (
          <DatePicker
            value={typeof value === "string" ? value : null}
            onChange={(iso) => {
              write(iso);
              close();
            }}
          />
        ) : (
          <OptionPicker
            column={column}
            seed={seed}
            value={
              column.kind === "select"
                ? typeof value === "string"
                  ? [value]
                  : []
                : Array.isArray(value)
                  ? (value as string[])
                  : []
            }
            onChange={(ids) => write(column.kind === "select" ? (ids[0] ?? null) : ids)}
            onDone={() => close()}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

export const GridCell = memo(function GridCell({
  column,
  colIndex,
  rowIndex,
  row,
}: {
  column: Column;
  colIndex: number;
  rowIndex: number;
  row: Row | undefined;
}) {
  const state = useGrid((s) => cellState(s.selection, rowIndex, colIndex));
  const inPanel = useGrid(
    (s) => !!row && s.panel?.rowId === row.id && s.panel.columnId === column.id,
  );
  const editing = useGrid((s) =>
    s.editing && s.editing.row === rowIndex && s.editing.col === colIndex ? s.editing : null,
  );
  const isDropTarget = useGrid((s) => s.dropTarget?.row === rowIndex && s.dropTarget.col === colIndex);

  if (!row) {
    return (
      <div className="flex h-full items-center border-r border-b border-grid-line px-2">
        <div className="h-2.5 w-3/5 animate-pulse rounded-full bg-muted" />
      </div>
    );
  }

  const value = row.cells[column.id] ?? emptyValue(column.kind);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    // Ignore events bubbling (through React portals) from popover editors, and
    // clicks inside the inline text editor.
    if (!e.currentTarget.contains(target) || target.closest("[data-cell-editor]")) return;
    const s = useGrid.getState();
    if (e.button === 2) {
      if (state === 0) s.selectCell(rowIndex, colIndex);
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();

    const attachment = target.closest<HTMLElement>("[data-attachment]");
    if (attachment) {
      // Keep focus in the grid so the arrow keys move on to other cells.
      s.openPanel(rowIndex, colIndex, { fileIndex: Number(attachment.dataset.attachment) });
      focusGrid();
      return;
    }
    if (target.closest("[data-add-file]")) {
      s.openPanel(rowIndex, colIndex);
      focusGrid();
      void s.pickFile(rowIndex, column.id);
      return;
    }
    if (target.closest("[data-open-panel]")) {
      s.openPanel(rowIndex, colIndex, { autoFocus: true });
      return;
    }
    if (target.closest("[data-open-url]") && typeof value === "string") {
      void openUrl(normalizeUrl(value)).catch((err) => s.reportError(err));
      return;
    }
    if (target.closest("[data-toggle]")) {
      s.selectCell(rowIndex, colIndex);
      focusGrid();
      void s.setCells([{ row: rowIndex, columnId: column.id, value: !value }]);
      return;
    }

    const sel = s.selection;
    const alreadyFocused =
      !e.shiftKey &&
      state === 2 &&
      sel &&
      sel.anchor.row === sel.focus.row &&
      sel.anchor.col === sel.focus.col;
    s.selectCell(rowIndex, colIndex, e.shiftKey);
    focusGrid();
    if (alreadyFocused) {
      // Second click on the focused cell opens its editor.
      s.startEditing();
    } else {
      dragging = true;
    }
  };

  const onMouseEnter = () => {
    if (dragging) useGrid.getState().selectCell(rowIndex, colIndex, true);
  };

  return (
    <div
      data-col={colIndex}
      className={cn(
        "group/cell relative h-full border-r border-b border-grid-line",
        inPanel && "bg-cell-selected/[0.07]",
        state === 1 && "bg-cell-selected/10",
        isDropTarget && "bg-cell-selected/15",
      )}
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
    >
      <div className="flex h-full items-center gap-1 overflow-hidden px-2 text-sm whitespace-nowrap">
        <CellDisplay column={column} value={value} />
      </div>
      {state === 2 && (
        <div className="pointer-events-none absolute inset-0 rounded-[2px] ring-2 ring-cell-selected ring-inset" />
      )}
      {isDropTarget && (
        <div className="pointer-events-none absolute inset-0 z-[1] rounded-[2px] border-2 border-dashed border-cell-selected" />
      )}
      {editing && (
        <CellEditor
          column={column}
          value={value}
          rowIndex={rowIndex}
          seed={editing.seed}
        />
      )}
    </div>
  );
});
