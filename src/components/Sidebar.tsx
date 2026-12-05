import { UpdateButton } from "@/components/UpdateButton";
import { useEffect, useRef, useState } from "react";
import { Ellipsis, Grid3x3, Keyboard, Moon, Pencil, Plus, Sheet, Sun, Trash } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { TableMeta } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGrid } from "@/store/useGrid";

function TableItem({ table, active }: { table: TableMeta; active: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(table.name);
  const inputRef = useRef<HTMLInputElement>(null);
  const { openTable, renameTable, deleteTable, requestConfirm } = useGrid.getState();

  useEffect(() => setName(table.name), [table.name]);
  useEffect(() => {
    if (renaming) inputRef.current?.select();
  }, [renaming]);

  const commit = () => {
    setRenaming(false);
    if (name.trim() && name !== table.name) void renameTable(table.id, name);
    else setName(table.name);
  };

  return (
    <div
      className={cn(
        "group flex h-8 items-center gap-2 rounded-md px-2 text-[13px]",
        active
          ? "bg-nav-active font-semibold text-nav-active-foreground"
          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
      )}
    >
      <Sheet className={cn("size-4 shrink-0", !active && "opacity-70")} />
      {renaming ? (
        <input
          ref={inputRef}
          value={name}
          className="min-w-0 flex-1 rounded-sm bg-background px-1 outline-none ring-1 ring-ring"
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") {
              setName(table.name);
              setRenaming(false);
            }
          }}
        />
      ) : (
        <button
          type="button"
          aria-current={active ? "page" : undefined}
          className="min-w-0 flex-1 truncate text-left rounded-sm focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => !active && void openTable(table.id)}
          onDoubleClick={() => setRenaming(true)}
        >
          {table.name}
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`More actions for ${table.name}`}
            className="rounded-sm p-0.5 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-ring hover:bg-background/70 data-[state=open]:opacity-100"
          >
            <Ellipsis className="size-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-40">
          <DropdownMenuItem onSelect={() => setTimeout(() => setRenaming(true), 0)}>
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() =>
              requestConfirm({
                title: `Delete “${table.name}”?`,
                description: "The table and all of its rows will be permanently deleted.",
                confirmLabel: "Delete table",
                onConfirm: () => void deleteTable(table.id),
              })
            }
          >
            <Trash />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function Sidebar() {
  const tables = useGrid((s) => s.tables);
  const activeTableId = useGrid((s) => s.activeTableId);
  const theme = useGrid((s) => s.theme);
  const { createTable, toggleTheme } = useGrid.getState();

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2 px-5 pt-4 pb-3">
        <div className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Grid3x3 aria-hidden className="size-3.5" />
        </div>
        <span className="font-semibold tracking-tight text-foreground">Gridbase</span>
      </div>
      <div className="px-3 pb-3">
        <button
          type="button"
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-sidebar-border bg-background text-[13px] font-medium text-foreground shadow-xs outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50"
          onClick={() => void createTable()}
        >
          <Plus aria-hidden className="size-4" />
          New table
        </button>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <nav aria-label="Tables" className="space-y-0.5 px-3 pb-2">
          {tables.map((t) => (
            <TableItem key={t.id} table={t} active={t.id === activeTableId} />
          ))}
        </nav>
      </ScrollArea>
      <div className="mx-3 space-y-0.5 border-t border-sidebar-border py-2">
        <UpdateButton />
        <Dialog>
          <DialogTrigger asChild>
            <button type="button" className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
              <Keyboard className="size-4" /> Keyboard shortcuts
            </button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Keyboard shortcuts</DialogTitle><DialogDescription>Use these shortcuts while working in the grid.</DialogDescription></DialogHeader>
            <dl className="space-y-3 text-sm">
              {[["Arrow keys / Tab", "Move between cells"], ["Enter", "Edit a cell or open its panel"], ["Shift + arrows", "Extend selection"], ["Ctrl + C / X / V", "Copy, cut, or paste cells"], ["Delete / Backspace", "Clear selected cells"], ["Ctrl + A", "Select all cells"], ["Ctrl + F", "Search rows"], ["Esc", "Cancel or close"], ["Alt + ↑ / ↓", "Previous or next row in side panel"]].map(([keys, action]) => (
                <div key={keys} className="flex items-center justify-between gap-4"><dt>{action}</dt><dd><kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs">{keys}</kbd></dd></div>
              ))}
            </dl>
          </DialogContent>
        </Dialog>
        <button
          type="button"
          className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-[13px] text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          onClick={toggleTheme}
        >
          {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>
      </div>
    </aside>
  );
}
