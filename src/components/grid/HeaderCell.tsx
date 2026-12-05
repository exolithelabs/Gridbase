import { useEffect, useRef, useState } from "react";
import type { Header } from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowLeft,
  ArrowLeftToLine,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  Check,
  ListFilter,
  Pencil,
  Plus,
  Trash,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { filterOps, KINDS, kindMeta, newId } from "@/lib/columns";
import type { Column, ColumnKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGrid } from "@/store/useGrid";
import { OptionsDialog } from "./OptionsDialog";

export function HeaderCell<T>({
  header,
  column,
  index,
  count,
}: {
  header: Header<T, unknown>;
  column: Column;
  index: number;
  count: number;
}) {
  const [open, setOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [name, setName] = useState(column.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const sorted = header.column.getIsSorted();
  const meta = kindMeta(column.kind);
  const hasOptions = column.kind === "select" || column.kind === "multi_select";

  useEffect(() => setName(column.name), [column.name]);
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => inputRef.current?.select());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const commitName = () => {
    const next = name.trim();
    if (next && next !== column.name) void useGrid.getState().updateColumn(column.id, { name: next });
    else setName(column.name);
  };

  const s = () => useGrid.getState();

  const addFilter = () => {
    const { view, setView, setFilterOpen } = s();
    setView({
      filters: [
        ...view.filters,
        { id: newId(), columnId: column.id, op: filterOps(column.kind)[0].op, value: null },
      ],
    });
    setFilterOpen(true);
  };

  const confirmDelete = () =>
    s().requestConfirm({
      title: `Delete “${column.name}”?`,
      description: "This permanently removes the property and every value in it.",
      confirmLabel: "Delete property",
      onConfirm: () => void s().deleteColumn(column.id),
    });

  return (
    <div
      className="relative h-full shrink-0 border-r border-b border-grid-line"
      style={{ width: header.getSize() }}
    >
      <DropdownMenu
        open={open}
        onOpenChange={(o) => {
          if (!o) commitName();
          setOpen(o);
        }}
      >
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-full w-full items-center gap-1.5 px-2 text-left text-xs text-foreground outline-none hover:bg-accent/70 data-[state=open]:bg-accent"
          >
            <span className="min-w-0 truncate font-medium">{column.name}</span>
            {sorted &&
              (sorted === "asc" ? (
                <ArrowUp aria-label="Sorted ascending" className="size-3.5 shrink-0 text-link" />
              ) : (
                <ArrowDown aria-label="Sorted descending" className="size-3.5 shrink-0 text-link" />
              ))}
            <span
              title={meta.label}
              className="ml-auto shrink-0 rounded bg-muted px-1 font-mono text-[10.5px] leading-4 font-medium tracking-wide text-muted-foreground"
            >
              <span className="sr-only">Type: </span>
              {meta.tag}
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60" onCloseAutoFocus={(e) => e.preventDefault()}>
          <div className="p-1">
            <Input
              ref={inputRef}
              value={name}
              className="h-8"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                // Keep the menu's typeahead from swallowing keystrokes.
                e.stopPropagation();
                if (e.key === "Enter") {
                  e.preventDefault();
                  setOpen(false);
                  commitName();
                } else if (e.key === "Escape") {
                  setName(column.name);
                  setOpen(false);
                }
              }}
            />
          </div>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <meta.icon />
              Type
              <span className="ml-auto text-xs text-muted-foreground">{meta.label}</span>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
              {KINDS.map((k) => (
                <DropdownMenuItem
                  key={k.kind}
                  onSelect={() => {
                    if (k.kind === column.kind) return;
                    if (k.kind === "file") {
                      // Text can't be turned into files, so existing values are lost.
                      s().requestConfirm({
                        title: `Convert “${column.name}” to Attachment?`,
                        description: "Existing values in this property will be cleared.",
                        confirmLabel: "Convert",
                        onConfirm: () => void s().changeColumnKind(column.id, "file"),
                      });
                    } else {
                      void s().changeColumnKind(column.id, k.kind);
                    }
                  }}
                >
                  <k.icon />
                  {k.label}
                  {k.kind === column.kind && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {hasOptions && (
            <DropdownMenuItem onSelect={() => setOptionsOpen(true)}>
              <Pencil />
              Edit options
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => header.column.toggleSorting(false)}>
            <ArrowUp />
            Sort ascending
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => header.column.toggleSorting(true)}>
            <ArrowDown />
            Sort descending
          </DropdownMenuItem>
          {sorted && (
            <DropdownMenuItem onSelect={() => header.column.clearSorting()}>
              <X />
              Remove sort
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={addFilter}>
            <ListFilter />
            Filter
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void s().addColumn("Column", "text", index)}>
            <ArrowLeftToLine />
            Insert left
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void s().addColumn("Column", "text", index + 1)}>
            <ArrowRightToLine />
            Insert right
          </DropdownMenuItem>
          <DropdownMenuItem disabled={index === 0} onSelect={() => void s().moveColumn(column.id, index - 1)}>
            <ArrowLeft />
            Move left
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={index === count - 1}
            onSelect={() => void s().moveColumn(column.id, index + 1)}
          >
            <ArrowRight />
            Move right
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={confirmDelete}>
            <Trash />
            Delete property
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <div
        onMouseDown={header.getResizeHandler()}
        onTouchStart={header.getResizeHandler()}
        className={cn(
          "absolute top-0 -right-[3px] z-10 h-full w-[6px] cursor-col-resize hover:bg-ring/60",
          header.column.getIsResizing() && "bg-ring",
        )}
      />
      {hasOptions && (
        <OptionsDialog column={column} open={optionsOpen} onOpenChange={setOptionsOpen} />
      )}
    </div>
  );
}

export function AddColumnButton({ onAdded }: { onAdded?: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  const create = async (kind: ColumnKind) => {
    setOpen(false);
    const col = await useGrid.getState().addColumn(name.trim() || kindMeta(kind).label, kind);
    setName("");
    if (col) onAdded?.();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-full w-[132px] shrink-0 items-center gap-1 border-r border-b border-grid-line px-3 text-xs font-medium text-muted-foreground hover:bg-accent/70 hover:text-foreground data-[state=open]:bg-accent"
        >
          <Plus aria-hidden className="size-3.5" />
          Add property
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <Input
          autoFocus
          placeholder="Property name"
          className="h-8"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void create("text");
          }}
        />
        <div className="px-2 pt-2.5 pb-1 text-[11px] font-medium text-muted-foreground">Type</div>
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
            onClick={() => void create(k.kind)}
          >
            <k.icon className="size-4 text-muted-foreground" />
            {k.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
