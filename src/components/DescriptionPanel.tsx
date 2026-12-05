import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGrid, type PanelTarget } from "@/store/useGrid";

const SAVE_DELAY = 400;

/** Side panel body for editing a description cell. Mount one per cell. */
export function DescriptionPanel({ target }: { target: PanelTarget }) {
  const stored = useGrid((s) => {
    const i = s.findRowIndex(target.rowId);
    const v = i >= 0 ? s.rowAt(i)?.cells[target.columnId] : null;
    return typeof v === "string" ? v : "";
  });

  const [draft, setDraft] = useState(target.seed ?? stored);
  const saved = useRef(stored);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // `saved` is a ref so the unmount flush sees it; this re-renders the status.
  const [, markSaved] = useState(0);

  const save = () => {
    const text = draftRef.current;
    if (text === saved.current) return;
    saved.current = text;
    markSaved((n) => n + 1);
    void useGrid.getState().updateCellById(target.rowId, target.columnId, text);
  };

  // Autosave shortly after typing stops, and on the way out.
  useEffect(() => {
    if (draft === saved.current) return;
    const t = setTimeout(save, SAVE_DELAY);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => save, []);

  // Pick up changes made elsewhere (paste, clear) while there's no local edit.
  useEffect(() => {
    if (stored !== saved.current && draftRef.current === saved.current) {
      saved.current = stored;
      setDraft(stored);
    }
  }, [stored]);

  // Runs again when this cell is reopened for editing while already showing
  // (the panel follows the selection). The first seed is the initial draft.
  const lastTarget = useRef(target);
  useLayoutEffect(() => {
    if (target !== lastTarget.current) {
      lastTarget.current = target;
      if (target.seed !== undefined) setDraft(target.seed);
    }
    const el = textareaRef.current;
    if (!el || !target.autoFocus) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [target]);

  const dirty = draft !== saved.current;
  const words = draft.trim() ? draft.trim().split(/\s+/).length : 0;

  return (
    <>
      <textarea
        ref={textareaRef}
        value={draft}
        spellCheck
        placeholder="Write a description…"
        className="min-h-0 flex-1 resize-none bg-transparent px-5 py-4 text-[15px] leading-7 outline-none select-text placeholder:text-muted-foreground/60"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
      />
      <div className="flex h-9 shrink-0 items-center gap-3 border-t px-4 text-xs text-muted-foreground tabular-nums">
        <span>
          {words.toLocaleString()} {words === 1 ? "word" : "words"} · {draft.length.toLocaleString()}{" "}
          {draft.length === 1 ? "character" : "characters"}
        </span>
        <span className="ml-auto">{dirty ? "Editing…" : "Saved"}</span>
        <span className="hidden sm:inline">Esc to close</span>
      </div>
    </>
  );
}
