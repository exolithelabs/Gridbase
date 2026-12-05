import {
  Calendar,
  CircleChevronDown,
  Hash,
  Link,
  List,
  NotebookText,
  Paperclip,
  SquareCheck,
  Type,
  type LucideIcon,
} from "lucide-react";
import type {
  Attachment,
  CellValue,
  Column,
  ColumnKind,
  Filter,
  FilterOp,
  OptionColor,
  SelectOption,
} from "./types";

export const KINDS: { kind: ColumnKind; label: string; tag: string; icon: LucideIcon }[] = [
  { kind: "text", label: "Text", tag: "TEXT", icon: Type },
  { kind: "description", label: "Description", tag: "LONG", icon: NotebookText },
  { kind: "number", label: "Number", tag: "NUM", icon: Hash },
  { kind: "select", label: "Select", tag: "SELECT", icon: CircleChevronDown },
  { kind: "multi_select", label: "Multi-select", tag: "MULTI", icon: List },
  { kind: "date", label: "Date", tag: "DATE", icon: Calendar },
  { kind: "checkbox", label: "Checkbox", tag: "BOOL", icon: SquareCheck },
  { kind: "url", label: "URL", tag: "URL", icon: Link },
  { kind: "file", label: "Attachment", tag: "FILE", icon: Paperclip },
];

export function kindMeta(kind: ColumnKind) {
  return KINDS.find((k) => k.kind === kind) ?? KINDS[0];
}

/** Kinds whose cells open in the right-hand side panel instead of in the grid. */
export function opensInPanel(kind: ColumnKind) {
  return kind === "description" || kind === "file";
}

export const OPTION_COLORS: OptionColor[] = [
  "gray",
  "brown",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "pink",
  "red",
];

export const optionColorClass: Record<OptionColor, string> = {
  gray: "bg-neutral-200/80 text-neutral-700 dark:bg-neutral-600/50 dark:text-neutral-200",
  brown: "bg-amber-900/15 text-amber-900 dark:bg-amber-800/40 dark:text-amber-100",
  orange: "bg-orange-200/70 text-orange-900 dark:bg-orange-700/40 dark:text-orange-100",
  yellow: "bg-yellow-200/80 text-yellow-900 dark:bg-yellow-600/35 dark:text-yellow-100",
  green: "bg-emerald-200/70 text-emerald-900 dark:bg-emerald-700/40 dark:text-emerald-100",
  blue: "bg-sky-200/70 text-sky-900 dark:bg-sky-700/40 dark:text-sky-100",
  purple: "bg-violet-200/70 text-violet-900 dark:bg-violet-700/40 dark:text-violet-100",
  pink: "bg-pink-200/70 text-pink-900 dark:bg-pink-700/40 dark:text-pink-100",
  red: "bg-red-200/70 text-red-900 dark:bg-red-700/40 dark:text-red-100",
};

export const optionSwatchClass: Record<OptionColor, string> = {
  gray: "bg-neutral-400",
  brown: "bg-amber-800",
  orange: "bg-orange-500",
  yellow: "bg-yellow-400",
  green: "bg-emerald-500",
  blue: "bg-sky-500",
  purple: "bg-violet-500",
  pink: "bg-pink-500",
  red: "bg-red-500",
};

const OP_LABELS: Record<FilterOp, string> = {
  contains: "contains",
  not_contains: "does not contain",
  eq: "is",
  neq: "is not",
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  is_empty: "is empty",
  is_not_empty: "is not empty",
  checked: "is checked",
  unchecked: "is unchecked",
};

const OPS_BY_KIND: Record<ColumnKind, FilterOp[]> = {
  text: ["contains", "not_contains", "eq", "neq", "is_empty", "is_not_empty"],
  description: ["contains", "not_contains", "is_empty", "is_not_empty"],
  url: ["contains", "not_contains", "eq", "neq", "is_empty", "is_not_empty"],
  number: ["eq", "neq", "gt", "gte", "lt", "lte", "is_empty", "is_not_empty"],
  checkbox: ["checked", "unchecked"],
  select: ["eq", "neq", "is_empty", "is_not_empty"],
  multi_select: ["contains", "not_contains", "is_empty", "is_not_empty"],
  date: ["eq", "lt", "gt", "lte", "gte", "is_empty", "is_not_empty"],
  file: ["contains", "not_contains", "is_empty", "is_not_empty"],
};

export function filterOps(kind: ColumnKind) {
  return OPS_BY_KIND[kind].map((op) => ({
    op,
    label:
      kind === "date" && (op === "lt" || op === "gt")
        ? op === "lt"
          ? "is before"
          : "is after"
        : OP_LABELS[op],
  }));
}

export function opNeedsValue(op: FilterOp) {
  return !["is_empty", "is_not_empty", "checked", "unchecked"].includes(op);
}

function parseFilterNumber(v: CellValue): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const cleaned = v.trim().replace(/[,_]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Whether the backend actually applies this filter. Mirrors `query.rs`, which
 * skips filters whose operator needs a value that is missing (or, for number
 * columns, not a number).
 */
export function filterIsApplied(column: Column | undefined, filter: Filter): boolean {
  if (!column) return false;
  if (!opNeedsValue(filter.op)) return true;
  const v = filter.value;
  const numeric = column.kind === "number" && filter.op !== "contains" && filter.op !== "not_contains";
  if (numeric) return parseFilterNumber(v) != null;
  if (typeof v === "number") return true;
  return typeof v === "string" && v.trim() !== "";
}

export function filterOpLabel(kind: ColumnKind, op: FilterOp) {
  return filterOps(kind).find((o) => o.op === op)?.label ?? OP_LABELS[op];
}

/** Human-readable form of a filter's value, or null when it has none. */
export function filterValueLabel(column: Column, filter: Filter): string | null {
  if (!opNeedsValue(filter.op)) return null;
  const v = filter.value;
  if (v == null || (typeof v === "string" && !v.trim())) return null;
  if (column.kind === "select" || column.kind === "multi_select") {
    return optionById(column, String(v))?.name ?? null;
  }
  if (column.kind === "date" && typeof v === "string") return formatDate(v.trim());
  return String(v).trim();
}

export function emptyValue(kind: ColumnKind): CellValue {
  if (kind === "checkbox") return false;
  if (kind === "multi_select" || kind === "file") return [];
  return null;
}

export function optionById(col: Column, id: string): SelectOption | undefined {
  return col.options.find((o) => o.id === id);
}

export function formatNumber(n: number) {
  return Number.isInteger(n)
    ? n.toLocaleString()
    : n.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

export function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function toIsoDate(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDate(iso: string) {
  const d = parseIsoDate(iso);
  return d ? dateFmt.format(d) : iso;
}

/** Plain-text form of a cell value (for copy, and for seeding editors). */
export function valueToText(col: Column, v: CellValue): string {
  if (v === null || v === undefined) return "";
  switch (col.kind) {
    case "checkbox":
      return v ? "Yes" : "";
    case "number":
      return typeof v === "number" ? String(v) : String(v);
    case "select":
      return optionById(col, String(v))?.name ?? "";
    case "file":
      return Array.isArray(v)
        ? (v as Attachment[]).map((a) => a.name).join(", ")
        : "";
    case "multi_select":
      return Array.isArray(v)
        ? (v as string[])
            .map((id) => optionById(col, id)?.name)
            .filter(Boolean)
            .join(", ")
        : "";
    default:
      return String(v);
  }
}

export function nextOptionColor(col: Column): OptionColor {
  return OPTION_COLORS[col.options.length % OPTION_COLORS.length];
}

export function newId() {
  return Math.random().toString(36).slice(2, 10);
}
