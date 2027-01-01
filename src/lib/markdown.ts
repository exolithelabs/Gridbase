/**
 * Description formatting, following Weave's notes: descriptions are Markdown
 * text (each one also a `.md` file in its table's folder), edited in a
 * WYSIWYG editor (TipTap) that never shows the symbols.
 *
 * - Headings 1–3, bold, italic, strikethrough, inline code, bullet and
 *   numbered lists, quotes, code blocks and dividers.
 * - No links: a URL stays text.
 * - A single line break is a line break, both ways (`breaks`, and a hard
 *   break written back as a plain newline), so text typed or pasted as plain
 *   lines reads as it was written.
 */
import type { Extensions } from "@tiptap/core";
import HardBreak from "@tiptap/extension-hard-break";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";

export function descriptionExtensions(extra: Extensions = []): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: false,
      underline: false,
      hardBreak: false,
    }),
    HardBreak.extend({
      renderMarkdown: () => "\n",
      // Shift+Enter only: Ctrl+Enter closes the side panel.
      addKeyboardShortcuts() {
        return { "Shift-Enter": () => this.editor.commands.setHardBreak() };
      },
    }),
    Markdown.configure({ markedOptions: { gfm: true, breaks: true } }),
    ...extra,
  ];
}

/** Markdown symbols taken out, for the one-line preview in a grid cell. */
export function plainText(markdown: unknown) {
  return String(markdown ?? "")
    .replace(/^```[^\n]*$/gm, "")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/gm, "")
    .replace(/^\s{0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/gm, "")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(?<![\w*])([*_])(?!\s)(.+?)(?<!\s)\1(?![\w*])/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, "$1");
}
