import { useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { newId, nextOptionColor, optionById } from "@/lib/columns";
import type { Column, SelectOption } from "@/lib/types";
import { useGrid } from "@/store/useGrid";
import { OptionBadge } from "./OptionBadge";

/** Picker for select (single) and multi-select cells. Creates options on the fly. */
export function OptionPicker({
  column,
  value,
  seed,
  onChange,
  onDone,
}: {
  column: Column;
  value: string[];
  seed?: string;
  onChange: (ids: string[]) => void;
  onDone: () => void;
}) {
  const multi = column.kind === "multi_select";
  const [query, setQuery] = useState(seed ?? "");
  const updateColumn = useGrid((s) => s.updateColumn);
  const trimmed = query.trim();
  const exact = column.options.some((o) => o.name.toLowerCase() === trimmed.toLowerCase());

  // Latest selection, ahead of the re-render, so quick successive picks or
  // creates build on each other instead of on a stale `value`.
  const valueRef = useRef(value);
  valueRef.current = value;
  const change = (ids: string[]) => {
    valueRef.current = ids;
    onChange(ids);
  };

  const pick = (opt: SelectOption) => {
    setQuery("");
    const current = valueRef.current;
    if (multi) {
      change(current.includes(opt.id) ? current.filter((v) => v !== opt.id) : [...current, opt.id]);
    } else {
      change(current[0] === opt.id ? [] : [opt.id]);
      onDone();
    }
  };

  const create = () => {
    if (!trimmed) return;
    // Read options from the store, not props: an earlier create may not have
    // re-rendered yet. updateColumn applies them optimistically, so the new
    // option can be assigned right away.
    const latest = useGrid.getState().columns.find((c) => c.id === column.id) ?? column;
    const opt: SelectOption = { id: newId(), name: trimmed, color: nextOptionColor(latest) };
    void updateColumn(column.id, { options: [...latest.options, opt] });
    pick(opt);
  };

  return (
    <Command className="w-64" loop>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b p-2">
          {value.map((id) => {
            const opt = optionById(column, id);
            return opt ? (
              <OptionBadge
                key={id}
                option={opt}
                onRemove={() => change(valueRef.current.filter((v) => v !== id))}
              />
            ) : null;
          })}
        </div>
      )}
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder={multi ? "Search or create options…" : "Search or create an option…"}
        onKeyDown={(e) => {
          if (e.key === "Backspace" && !query && multi && value.length) {
            change(valueRef.current.slice(0, -1));
          }
        }}
      />
      <CommandList className="max-h-64">
        <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
          No options yet. Type to create one.
        </CommandEmpty>
        {column.options.length > 0 && (
          <CommandGroup heading={multi ? "Select options" : "Select an option"}>
            {column.options.map((opt) => (
              <CommandItem key={opt.id} value={opt.name} onSelect={() => pick(opt)}>
                <OptionBadge option={opt} />
                {value.includes(opt.id) && <Check className="ml-auto size-4" />}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {trimmed && !exact && (
          <CommandGroup forceMount>
            <CommandItem forceMount value={`__create__${trimmed}`} onSelect={create}>
              <Plus className="size-4" />
              Create
              <OptionBadge option={{ id: "", name: trimmed, color: nextOptionColor(column) }} />
            </CommandItem>
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}
