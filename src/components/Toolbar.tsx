import { useEffect, useRef, useState } from "react";
import { ArrowUpDown, ListFilter, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  filterIsApplied,
  filterOpLabel,
  filterOps,
  filterValueLabel,
  kindMeta,
  newId,
  opNeedsValue,
} from "@/lib/columns";
import type { CellValue, Column, Filter, FilterOp } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGrid } from "@/store/useGrid";

export const SEARCH_INPUT_ID = "gridbase-search";

/** Input that reports changes after the user pauses typing. */
function DebouncedInput({
  value,
  onChange,
  delay = 250,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "onChange" | "value"> & {
  value: string;
  onChange: (v: string) => void;
  delay?: number;
}) {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => latest.current(text), delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, delay]);
  return <Input {...props} value={text} onChange={(e) => setText(e.target.value)} />;
}

function ColumnSelect({
  columns,
  value,
  onChange,
}: {
  columns: Column[];
  value: number;
  onChange: (id: number) => void;
}) {
  return (
    <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger size="sm" className="w-40">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {columns.map((c) => {
          const Icon = kindMeta(c.kind).icon;
          return (
            <SelectItem key={c.id} value={String(c.id)}>
              <Icon className="text-muted-foreground" />
              {c.name}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function FilterValue({
  column,
  filter,
  onChange,
}: {
  column: Column;
  filter: Filter;
  onChange: (v: CellValue) => void;
}) {
  if (!opNeedsValue(filter.op)) return <div className="flex-1" />;
  if (column.kind === "select" || column.kind === "multi_select") {
    return (
      <Select value={typeof filter.value === "string" ? filter.value : ""} onValueChange={onChange}>
        <SelectTrigger size="sm" className="min-w-0 flex-1">
          <SelectValue placeholder="Select an option" />
        </SelectTrigger>
        <SelectContent>
          {column.options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <DebouncedInput
      className="h-8 min-w-0 flex-1"
      placeholder={column.kind === "date" ? "YYYY-MM-DD" : "Value"}
      inputMode={column.kind === "number" ? "decimal" : undefined}
      value={filter.value == null ? "" : String(filter.value)}
      onChange={(v) => onChange(v === "" ? null : v)}
    />
  );
}

function FilterPopover() {
  const open = useGrid((s) => s.filterOpen);
  const setOpen = useGrid((s) => s.setFilterOpen);
  const filters = useGrid((s) => s.view.filters);
  const columns = useGrid((s) => s.columns);
  const setView = useGrid((s) => s.setView);

  const update = (id: string, patch: Partial<Filter>) =>
    setView({ filters: filters.map((f) => (f.id === id ? { ...f, ...patch } : f)) });

  const add = () => {
    const col = columns[0];
    if (!col) return;
    setView({
      filters: [...filters, { id: newId(), columnId: col.id, op: filterOps(col.kind)[0].op, value: null }],
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="shadow-none">
          <ListFilter />
          Filter
          {filters.length > 0 && <span className="text-link tabular-nums">· {filters.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[540px] p-2">
        {filters.length === 0 && (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">
            No filters. Rows matching every filter are shown.
          </p>
        )}
        <div className="space-y-1.5">
          {filters.map((f, i) => {
            const column = columns.find((c) => c.id === f.columnId);
            if (!column) return null;
            return (
              <div key={f.id} className="flex items-center gap-1.5">
                <span className="w-12 shrink-0 text-right text-xs text-muted-foreground">
                  {i === 0 ? "Where" : "And"}
                </span>
                <ColumnSelect
                  columns={columns}
                  value={f.columnId}
                  onChange={(columnId) => {
                    const next = columns.find((c) => c.id === columnId)!;
                    update(f.id, { columnId, op: filterOps(next.kind)[0].op, value: null });
                  }}
                />
                <Select value={f.op} onValueChange={(op) => update(f.id, { op: op as FilterOp })}>
                  <SelectTrigger size="sm" className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {filterOps(column.kind).map((o) => (
                      <SelectItem key={o.op} value={o.op}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FilterValue column={column} filter={f} onChange={(value) => update(f.id, { value })} />
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground"
                  onClick={() => setView({ filters: filters.filter((x) => x.id !== f.id) })}
                >
                  <X />
                </Button>
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex justify-between">
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={add}>
            <Plus />
            Add filter
          </Button>
          {filters.length > 0 && (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setView({ filters: [] })}>
              Clear all
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SortPopover() {
  const sorts = useGrid((s) => s.view.sorts);
  const columns = useGrid((s) => s.columns);
  const setView = useGrid((s) => s.setView);

  const add = () => {
    const col = columns.find((c) => !sorts.some((s) => s.columnId === c.id));
    if (col) setView({ sorts: [...sorts, { columnId: col.id, desc: false }] });
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="shadow-none">
          <ArrowUpDown />
          Sort
          {sorts.length > 0 && <span className="text-link tabular-nums">· {sorts.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] p-2">
        {sorts.length === 0 && (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">No sorts. Rows keep their manual order.</p>
        )}
        <div className="space-y-1.5">
          {sorts.map((s, i) => (
            <div key={`${s.columnId}-${i}`} className="flex items-center gap-1.5">
              <ColumnSelect
                columns={columns.filter((c) => c.id === s.columnId || !sorts.some((x) => x.columnId === c.id))}
                value={s.columnId}
                onChange={(columnId) =>
                  setView({ sorts: sorts.map((x, j) => (j === i ? { ...x, columnId } : x)) })
                }
              />
              <Select
                value={s.desc ? "desc" : "asc"}
                onValueChange={(v) => setView({ sorts: sorts.map((x, j) => (j === i ? { ...x, desc: v === "desc" } : x)) })}
              >
                <SelectTrigger size="sm" className="flex-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="asc">Ascending</SelectItem>
                  <SelectItem value="desc">Descending</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 text-muted-foreground"
                onClick={() => setView({ sorts: sorts.filter((_, j) => j !== i) })}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="mt-1.5 text-muted-foreground"
          disabled={sorts.length >= columns.length}
          onClick={add}
        >
          <Plus />
          Add sort
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function TableTitle() {
  const table = useGrid((s) => s.tables.find((t) => t.id === s.activeTableId));
  const renameTable = useGrid((s) => s.renameTable);
  const [name, setName] = useState(table?.name ?? "");
  useEffect(() => setName(table?.name ?? ""), [table?.name]);
  if (!table) return null;
  return (
    <input
      value={name}
      aria-label="Table name"
      spellCheck={false}
      className="-ml-1.5 w-full max-w-xl min-w-0 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-xl font-semibold tracking-tight outline-none hover:border-border focus:border-primary focus:ring-1 focus:ring-primary"
      onChange={(e) => setName(e.target.value)}
      onBlur={() => name !== table.name && void renameTable(table.id, name)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setName(table.name);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

const focusSearch = () => document.getElementById(SEARCH_INPUT_ID)?.focus();

/**
 * Search field. It keeps its own text so it can be cleared at once, even while
 * a debounced update is still pending; the store gets the text after a pause.
 * Mounted per table (see Toolbar), so a pending search never carries over.
 */
function SearchBox() {
  const search = useGrid((s) => s.view.search);
  const setView = useGrid((s) => s.setView);
  const [text, setText] = useState(search);
  const inputRef = useRef<HTMLInputElement>(null);
  /** The search this box last committed, so its own commits aren't echoed back. */
  const sent = useRef(search);

  // Follow outside changes (e.g. "Clear search" in the empty state). Echoes of
  // this box's own commits are ignored: they could overwrite newer typing.
  useEffect(() => {
    if (search !== sent.current) {
      sent.current = search;
      setText(search);
    }
  }, [search]);

  const commit = (value: string) => {
    sent.current = value;
    setView({ search: value });
  };

  useEffect(() => {
    if (text === useGrid.getState().view.search) return;
    const t = setTimeout(() => commit(text), 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const clear = () => {
    setText("");
    if (useGrid.getState().view.search !== "") commit("");
  };

  return (
    <div className="relative w-56">
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={inputRef}
        id={SEARCH_INPUT_ID}
        type="text"
        role="searchbox"
        aria-label="Search rows"
        aria-keyshortcuts="Control+F"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search…"
        spellCheck={false}
        className={cn(
          "h-8 bg-background pl-8 text-[13px] shadow-none md:text-[13px] dark:bg-input/30",
          text ? "pr-8" : "pr-14",
        )}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            clear();
            e.currentTarget.blur();
          }
        }}
      />
      {text ? (
        <button
          type="button"
          aria-label="Clear search"
          title="Clear search (Esc)"
          className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => {
            clear();
            inputRef.current?.focus();
          }}
        >
          <X className="size-3.5" />
        </button>
      ) : (
        <kbd
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 rounded border bg-muted px-1.5 py-px font-mono text-[11px] font-medium text-muted-foreground"
        >
          Ctrl+F
        </kbd>
      )}
    </div>
  );
}

function FilterChip({
  filter,
  column,
  onRemove,
}: {
  filter: Filter;
  column: Column;
  onRemove: () => void;
}) {
  const setFilterOpen = useGrid((s) => s.setFilterOpen);
  const applied = filterIsApplied(column, filter);
  const op = filterOpLabel(column.kind, filter.op);
  const value = filterValueLabel(column, filter);
  // An applied select filter whose option was since deleted still matches nothing.
  const shownValue = value ?? (applied && opNeedsValue(filter.op) ? "deleted option" : null);
  const description = [column.name, op, shownValue].filter(Boolean).join(" ");
  const label = applied ? description : `${description} (no value yet, not applied)`;

  return (
    <li
      className={cn(
        "flex h-6 max-w-80 items-center rounded-md border bg-background text-xs text-foreground dark:bg-input/30",
        !applied && "border-dashed text-muted-foreground",
      )}
    >
      <button
        type="button"
        title={applied ? `Edit filter: ${description}` : "This filter needs a value before it applies"}
        aria-label={`Edit filter: ${label}`}
        className="flex h-full min-w-0 items-center gap-1 rounded-l-md pr-1 pl-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={() => setFilterOpen(true)}
      >
        <span className="max-w-40 truncate text-muted-foreground">{column.name}</span>
        <span className="shrink-0">{op}</span>
        {opNeedsValue(filter.op) && (
          <span className={cn("truncate", shownValue ? "font-semibold" : "italic")}>{shownValue ?? "…"}</span>
        )}
      </button>
      <button
        type="button"
        data-chip-remove
        aria-label={`Remove filter: ${label}`}
        title="Remove filter"
        className="mr-1 flex size-4 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={onRemove}
      >
        <X className="size-3" />
      </button>
    </li>
  );
}

/** Full-width strip under the toolbar listing the view's filters. */
function FilterStrip() {
  const filters = useGrid((s) => s.view.filters);
  const columns = useGrid((s) => s.columns);
  const setView = useGrid((s) => s.setView);
  const listRef = useRef<HTMLUListElement>(null);
  const visible = filters.flatMap((f) => {
    const column = columns.find((c) => c.id === f.columnId);
    return column ? [{ filter: f, column }] : [];
  });
  if (visible.length === 0) return null;

  const remove = (index: number) => {
    // Removing a chip unmounts the focused button. Move focus first, to the chip
    // that takes its place (or the previous one), else to the search box.
    const buttons = [...(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-chip-remove]") ?? [])];
    const next = buttons[index + 1] ?? buttons[index - 1];
    if (next) next.focus();
    else focusSearch();
    const id = visible[index].filter.id;
    setView({ filters: filters.filter((f) => f.id !== id) });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 border-b bg-surface-low px-6 py-1.5">
      <span id="gridbase-filters-label" className="text-xs font-medium text-muted-foreground">
        Filters:
      </span>
      <ul ref={listRef} aria-labelledby="gridbase-filters-label" className="flex flex-wrap items-center gap-1.5">
        {visible.map(({ filter, column }, i) => (
          <FilterChip key={filter.id} filter={filter} column={column} onRemove={() => remove(i)} />
        ))}
      </ul>
      <button
        type="button"
        className="h-6 rounded-md px-2 text-xs font-medium text-link outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onClick={() => {
          focusSearch();
          setView({ filters: [] });
        }}
      >
        Clear filters
      </button>
    </div>
  );
}

export function Toolbar() {
  const addRow = useGrid((s) => s.addRow);
  const activeTableId = useGrid((s) => s.activeTableId);

  return (
    <div className="shrink-0">
      <div className="border-b px-6 pt-4 pb-2">
        <TableTitle />
      </div>
      <div className="flex items-center gap-2 border-b bg-surface px-6 py-2">
        <SearchBox key={activeTableId ?? undefined} />
        <FilterPopover />
        <SortPopover />
        <Button size="sm" className="ml-auto" onClick={() => void addRow()}>
          <Plus />
          New
        </Button>
      </div>
      <FilterStrip />
    </div>
  );
}
