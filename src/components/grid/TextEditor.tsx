import { useLayoutEffect, useRef, useState } from "react";
import type { CellValue, Column } from "@/lib/types";
import { cn } from "@/lib/utils";

export type Move = "down" | "up" | "right" | "left" | null;

function parseNumber(text: string): number | null | undefined {
  const t = text.trim().replace(/[,_\s]/g, "");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Quick in-cell editor for text, url and number columns. A single-line input
 * that exactly covers the cell. Enter commits and moves down (Shift+Enter up),
 * Tab moves sideways, Escape cancels. Line breaks in the initial value are
 * flattened to spaces; multi-line content belongs in description columns.
 */
export function TextEditor({
  column,
  initial,
  onCommit,
  onCancel,
}: {
  column: Column;
  initial: string;
  onCommit: (value: CellValue, move: Move) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(() => initial.replace(/\s*[\r\n]+\s*/g, " "));
  const done = useRef(false);
  const ref = useRef<HTMLInputElement>(null);
  const isNumber = column.kind === "number";

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const finish = (move: Move) => {
    if (done.current) return;
    done.current = true;
    if (isNumber) {
      const n = parseNumber(text);
      // Invalid numbers keep the old value.
      if (n === undefined) return onCancel();
      return onCommit(n, move);
    }
    onCommit(text, move);
  };

  return (
    <input
      ref={ref}
      data-cell-editor
      value={text}
      spellCheck={column.kind === "text"}
      inputMode={isNumber ? "decimal" : column.kind === "url" ? "url" : undefined}
      className={cn(
        "absolute inset-0 z-30 size-full rounded-[3px] bg-popover px-2 text-sm text-popover-foreground shadow-lg ring-2 ring-cell-selected outline-none ring-inset select-text",
        isNumber && "text-right tabular-nums",
      )}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(null)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") {
          e.preventDefault();
          finish(e.shiftKey ? "up" : "down");
        } else if (e.key === "Tab") {
          e.preventDefault();
          finish(e.shiftKey ? "left" : "right");
        } else if (e.key === "Escape") {
          e.preventDefault();
          done.current = true;
          onCancel();
        }
      }}
    />
  );
}
