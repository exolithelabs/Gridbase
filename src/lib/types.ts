export type ColumnKind =
  | "text"
  | "description"
  | "number"
  | "checkbox"
  | "select"
  | "multi_select"
  | "date"
  | "url"
  | "file";

export type OptionColor =
  | "gray"
  | "brown"
  | "orange"
  | "yellow"
  | "green"
  | "blue"
  | "purple"
  | "pink"
  | "red";

export interface SelectOption {
  id: string;
  name: string;
  color: OptionColor;
}

/** One file in a `file` cell. Paths are relative to the database's folder. */
export interface Attachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  path: string;
  /** Small preview image generated for raster images. */
  thumb?: string;
}

export interface Column {
  id: number;
  tableId: number;
  name: string;
  kind: ColumnKind;
  position: number;
  width: number;
  options: SelectOption[];
}

/**
 * text/url/date/select: string, number: number, checkbox: boolean,
 * multi_select: option ids, file: attachment metadata.
 */
export type CellValue = string | number | boolean | string[] | Attachment[] | null;

export interface Row {
  id: number;
  /** Keyed by column id. */
  cells: Record<string, CellValue>;
}

export interface RowPage {
  rows: Row[];
  total: number;
}

export interface Sort {
  columnId: number;
  desc: boolean;
}

export type FilterOp =
  | "contains"
  | "not_contains"
  | "eq"
  | "neq"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "is_empty"
  | "is_not_empty"
  | "checked"
  | "unchecked";

export interface Filter {
  id: string;
  columnId: number;
  op: FilterOp;
  value: CellValue;
}

export interface ViewQuery {
  sorts: Sort[];
  filters: Filter[];
  search: string;
}

export interface TableMeta {
  id: number;
  name: string;
  icon: string | null;
  view: ViewQuery;
  createdAt: number;
}

export interface CellUpdate {
  rowId: number;
  columnId: number;
  value: CellValue;
}

export interface TextUpdate {
  rowId: number;
  columnId: number;
  text: string;
}

export interface ColumnPatch {
  name?: string;
  width?: number;
  options?: SelectOption[];
}

export interface RowAnchor {
  rowId: number;
  above: boolean;
}
