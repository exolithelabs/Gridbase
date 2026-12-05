import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { kindMeta, opensInPanel } from "@/lib/columns";
import { focusGrid } from "@/lib/gridFocus";
import type { Column } from "@/lib/types";
import { useGrid, type PanelTarget } from "@/store/useGrid";
import { AttachmentPanel } from "./AttachmentPanel";
import { DescriptionPanel } from "./DescriptionPanel";

const MIN_WIDTH = 320;
const MAX_WIDTH = 760;
// Named for the panel's original text-only use; kept so saved widths survive.
const WIDTH_KEY = "gridbase:textPanelWidth";

function storedWidth() {
  try {
    const w = Number(localStorage.getItem(WIDTH_KEY));
    return w >= MIN_WIDTH && w <= MAX_WIDTH ? w : 440;
  } catch {
    return 440;
  }
}

/** Right-hand panel for description and attachment cells. */
export function SidePanel() {
  const target = useGrid((s) => s.panel);
  const column = useGrid((s) => s.columns.find((c) => c.id === s.panel?.columnId));
  if (!target || !column || !opensInPanel(column.kind)) return null;
  return <PanelShell target={target} column={column} />;
}

function PanelShell({ target, column }: { target: PanelTarget; column: Column }) {
  const colIndex = useGrid((s) => s.columns.findIndex((c) => c.id === target.columnId));
  const rowIndex = useGrid((s) => s.findRowIndex(target.rowId));
  const total = useGrid((s) => s.total);
  const [width, setWidth] = useState(storedWidth);
  const panelRef = useRef<HTMLElement>(null);

  const isFile = column.kind === "file";
  const Icon = kindMeta(column.kind).icon;

  // Opening an attachment cell for editing focuses its add button, or else the
  // panel itself. This lives here rather than in AttachmentPanel because a
  // child's layout effects run before `panelRef` is attached. `target` is a new
  // object on every open, so reopening focuses again.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel || !isFile || !target.autoFocus) return;
    (panel.querySelector<HTMLElement>("[data-panel-focus]") ?? panel).focus({ preventScroll: true });
  }, [target, isFile]);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let next = startWidth;
    const onMove = (ev: MouseEvent) => {
      next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + startX - ev.clientX));
      setWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      try {
        localStorage.setItem(WIDTH_KEY, String(next));
      } catch {
        /* storage unavailable */
      }
    };
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // The description editor saves any pending draft when it unmounts.
  const close = () => {
    useGrid.getState().closePanel();
    focusGrid();
  };

  const go = (delta: number) => {
    const next = rowIndex + delta;
    if (rowIndex < 0 || next < 0 || next >= total) return;
    // Attachment controls come and go with the file, so hold focus on the
    // panel itself; descriptions focus their textarea.
    if (isFile) panelRef.current?.focus({ preventScroll: true });
    useGrid.getState().openPanel(next, colIndex, { autoFocus: !isFile });
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return;
    const vertical = e.key === "ArrowUp" || e.key === "ArrowDown";
    // Media controls use the plain arrow keys themselves.
    const inMedia = !!(e.target as HTMLElement).closest("video, audio");
    if (e.key === "Escape" || (!isFile && e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      close();
    } else if (vertical && (e.altKey || (isFile && !inMedia))) {
      e.preventDefault();
      go(e.key === "ArrowUp" ? -1 : 1);
    }
  };

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      aria-label={`${column.name} panel`}
      data-file-panel={isFile || undefined}
      className="relative flex shrink-0 flex-col border-l bg-background shadow-[-8px_0_24px_-16px_rgb(0_0_0/0.25)] outline-none animate-in fade-in slide-in-from-right-4 duration-150"
      style={{ width }}
      onKeyDown={onKeyDown}
    >
      <div
        className="absolute inset-y-0 -left-1 z-10 w-2 cursor-col-resize hover:bg-ring/40"
        onMouseDown={startResize}
        title="Drag to resize"
      />
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
          <Icon className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate font-medium">{column.name}</span>
          {rowIndex >= 0 && (
            <span className="shrink-0 text-muted-foreground tabular-nums">
              · Row {(rowIndex + 1).toLocaleString()}
            </span>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          title="Previous row (Alt+↑)"
          disabled={rowIndex <= 0}
          onClick={() => go(-1)}
        >
          <ChevronUp />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          title="Next row (Alt+↓)"
          disabled={rowIndex < 0 || rowIndex >= total - 1}
          onClick={() => go(1)}
        >
          <ChevronDown />
        </Button>
        <Button variant="ghost" size="icon" className="size-7" title="Close (Esc)" onClick={close}>
          <X />
        </Button>
      </div>
      {isFile ? (
        <AttachmentPanel target={target} rowIndex={rowIndex} colIndex={colIndex} panelRef={panelRef} />
      ) : (
        // Remount per cell so drafts never leak between cells.
        <DescriptionPanel key={`${target.rowId}:${target.columnId}`} target={target} />
      )}
    </aside>
  );
}
