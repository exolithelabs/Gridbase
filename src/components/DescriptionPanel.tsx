import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { Bold, Italic, List, ListOrdered, Quote, Redo2, Strikethrough, Undo2 } from "lucide-react";
import { descriptionExtensions, plainText } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { useGrid, type PanelTarget } from "@/store/useGrid";

const SAVE_DELAY = 400;

type Tool = { id: string; title: string; label?: string; icon?: ReactNode; active?: (e: Editor) => boolean; run: (e: Editor) => void };

const CONTAINERS = ["bulletList", "orderedList", "blockquote"];
const chain = (e: Editor) => e.chain().focus();

// The formatting toolbar, as in Weave's note editor.
const BLOCKS: Tool[] = [
  {
    id: "p",
    label: "Text",
    title: "Normal text (Ctrl+Alt+0)",
    // Lit only for a plain paragraph, not one inside a list or quote.
    active: (e) => e.isActive("paragraph") && !CONTAINERS.some((c) => e.isActive(c)),
    run: (e) => chain(e).setParagraph().run(),
  },
  ...([1, 2, 3] as const).map((level) => ({
    id: `h${level}`,
    label: `H${level}`,
    title: `Heading ${level} (Ctrl+Alt+${level})`,
    active: (e: Editor) => e.isActive("heading", { level }),
    run: (e: Editor) => chain(e).toggleHeading({ level }).run(),
  })),
];
const MARKS: Tool[] = [
  { id: "b", title: "Bold (Ctrl+B)", icon: <Bold />, active: (e) => e.isActive("bold"), run: (e) => chain(e).toggleBold().run() },
  { id: "i", title: "Italic (Ctrl+I)", icon: <Italic />, active: (e) => e.isActive("italic"), run: (e) => chain(e).toggleItalic().run() },
  {
    id: "s",
    title: "Strikethrough (Ctrl+Shift+S)",
    icon: <Strikethrough />,
    active: (e) => e.isActive("strike"),
    run: (e) => chain(e).toggleStrike().run(),
  },
];
const LISTS: Tool[] = [
  {
    id: "ul",
    title: "Bullet list (Ctrl+Shift+8)",
    icon: <List />,
    active: (e) => e.isActive("bulletList"),
    run: (e) => chain(e).toggleBulletList().run(),
  },
  {
    id: "ol",
    title: "Numbered list (Ctrl+Shift+7)",
    icon: <ListOrdered />,
    active: (e) => e.isActive("orderedList"),
    run: (e) => chain(e).toggleOrderedList().run(),
  },
  {
    id: "quote",
    title: "Quote (Ctrl+Shift+B)",
    icon: <Quote />,
    active: (e) => e.isActive("blockquote"),
    run: (e) => chain(e).toggleBlockquote().run(),
  },
];

function ToolButton({ editor, tool, disabled }: { editor: Editor; tool: Tool; disabled?: boolean }) {
  const on = !!tool.active?.(editor);
  return (
    <button
      type="button"
      title={tool.title}
      aria-label={tool.label ? undefined : tool.title}
      aria-pressed={tool.active ? on : undefined}
      disabled={disabled}
      // Keep focus (and the selection) in the text.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => tool.run(editor)}
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-muted-foreground transition-colors [&_svg]:size-4",
        tool.label && "px-2 text-xs font-bold tracking-wide",
        "hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-35",
        on && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
      )}
    >
      {tool.label ?? tool.icon}
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const sep = <span className="mx-1.5 h-5 w-px bg-border" />;
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex shrink-0 flex-wrap items-center justify-center gap-0.5 border-b bg-muted/30 px-3 py-1.5"
    >
      {BLOCKS.map((t) => (
        <ToolButton key={t.id} editor={editor} tool={t} />
      ))}
      {sep}
      {MARKS.map((t) => (
        <ToolButton key={t.id} editor={editor} tool={t} />
      ))}
      {sep}
      {LISTS.map((t) => (
        <ToolButton key={t.id} editor={editor} tool={t} />
      ))}
      {sep}
      <ToolButton
        editor={editor}
        tool={{ id: "undo", title: "Undo (Ctrl+Z)", icon: <Undo2 />, run: (e) => chain(e).undo().run() }}
        disabled={!editor.can().undo()}
      />
      <ToolButton
        editor={editor}
        tool={{ id: "redo", title: "Redo (Ctrl+Shift+Z)", icon: <Redo2 />, run: (e) => chain(e).redo().run() }}
        disabled={!editor.can().redo()}
      />
    </div>
  );
}

/**
 * Side panel body for editing a description cell: a WYSIWYG Markdown editor
 * with a formatting toolbar. Opening a description never rewrites it; only
 * edits are saved. Mount one per cell.
 */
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
  // `saved` is a ref so the unmount flush sees it; this re-renders the status.
  const [, markSaved] = useState(0);

  const editor = useEditor({
    extensions: descriptionExtensions([Placeholder.configure({ placeholder: "Write a description…" })]),
    content: draft,
    contentType: "markdown",
    // The toolbar shows which formats are on at the cursor.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { class: "description-prose", "aria-label": "Description", spellcheck: "true" },
    },
    onUpdate: ({ editor: e }) => setDraft(e.isEmpty ? "" : e.getMarkdown()),
  });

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
      editor?.commands.setContent(stored, { contentType: "markdown", emitUpdate: false });
    }
  }, [stored, editor]);

  // Runs again when this cell is reopened for editing while already showing
  // (the panel follows the selection). The first seed is the initial draft.
  const lastTarget = useRef(target);
  useLayoutEffect(() => {
    if (!editor) return;
    if (target !== lastTarget.current) {
      lastTarget.current = target;
      if (target.seed !== undefined) {
        editor.commands.setContent(target.seed, { contentType: "markdown", emitUpdate: false });
        setDraft(target.seed);
      }
    }
    if (target.autoFocus) editor.commands.focus("end", { scrollIntoView: false });
  }, [target, editor]);

  const dirty = draft !== saved.current;
  const plain = plainText(draft).trim();
  const words = plain ? plain.split(/\s+/).length : 0;

  return (
    <>
      {editor && <Toolbar editor={editor} />}
      <EditorContent
        editor={editor}
        className="min-h-0 flex-1 cursor-text overflow-y-auto select-text"
        onBlur={save}
        onClick={(e) => {
          // Clicking below the text puts the cursor at its end.
          if (e.target === e.currentTarget) editor?.commands.focus("end");
        }}
      />
      <div className="flex h-9 shrink-0 items-center gap-3 border-t px-4 text-xs text-muted-foreground tabular-nums">
        <span>
          {words.toLocaleString()} {words === 1 ? "word" : "words"}
        </span>
        <span className="ml-auto">{dirty ? "Editing…" : "Saved"}</span>
        <span className="hidden sm:inline">Esc to close</span>
      </div>
    </>
  );
}
