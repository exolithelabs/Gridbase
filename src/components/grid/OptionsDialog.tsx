import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { newId, OPTION_COLORS, optionSwatchClass } from "@/lib/columns";
import type { Column, SelectOption } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGrid } from "@/store/useGrid";

export function OptionsDialog({
  column,
  open,
  onOpenChange,
}: {
  column: Column;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [options, setOptions] = useState<SelectOption[]>(column.options);

  useEffect(() => {
    if (open) setOptions(column.options);
  }, [open, column.options]);

  const patch = (id: string, p: Partial<SelectOption>) =>
    setOptions((opts) => opts.map((o) => (o.id === id ? { ...o, ...p } : o)));

  const move = (i: number, delta: number) =>
    setOptions((opts) => {
      const next = opts.slice();
      const [o] = next.splice(i, 1);
      next.splice(i + delta, 0, o);
      return next;
    });

  const save = () => {
    const seen = new Set<string>();
    const cleaned = options
      .map((o) => ({ ...o, name: o.name.trim() }))
      .filter((o) => {
        const key = o.name.toLowerCase();
        if (!o.name || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    void useGrid.getState().updateColumn(column.id, { options: cleaned });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Options for “{column.name}”</DialogTitle>
          <DialogDescription>
            Option order is also the sort order. Deleting an option clears it from every row.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] space-y-1.5 overflow-y-auto pr-1">
          {options.length === 0 && (
            <p className="py-4 text-center text-sm text-muted-foreground">No options yet.</p>
          )}
          {options.map((o, i) => (
            <div key={o.id} className="flex items-center gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    title="Color"
                    className="flex size-8 shrink-0 items-center justify-center rounded-md border hover:bg-accent"
                  >
                    <span className={cn("size-3.5 rounded-full", optionSwatchClass[o.color])} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-36">
                  {OPTION_COLORS.map((c) => (
                    <DropdownMenuItem key={c} onSelect={() => patch(o.id, { color: c })}>
                      <span className={cn("size-3 rounded-full", optionSwatchClass[c])} />
                      <span className="capitalize">{c}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Input
                value={o.name}
                className="h-8"
                onChange={(e) => patch(o.id, { name: e.target.value })}
              />
              <Button variant="ghost" size="icon" className="size-8" disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8"
                disabled={i === options.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-destructive"
                onClick={() => setOptions((opts) => opts.filter((x) => x.id !== o.id))}
              >
                <Trash />
              </Button>
            </div>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() =>
            setOptions((opts) => [
              ...opts,
              { id: newId(), name: "", color: OPTION_COLORS[opts.length % OPTION_COLORS.length] },
            ])
          }
        >
          <Plus />
          Add option
        </Button>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
