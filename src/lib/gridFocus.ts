// The grid takes keyboard input through a hidden textarea ("focus sink").
// Using a real editable element means native copy/paste events always fire,
// even in WebKitGTK where a focused <div> doesn't receive them.
let sink: HTMLTextAreaElement | null = null;

export function registerFocusSink(el: HTMLTextAreaElement | null) {
  sink = el;
}

export function focusGrid() {
  sink?.focus({ preventScroll: true });
}

export function isGridFocused() {
  return !!sink && document.activeElement === sink;
}
