import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, parseIsoDate, toIsoDate } from "@/lib/columns";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const monthFmt = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

/** Parses the loose formats people type: 2026-03-07, 2026/3/7, "Mar 7 2026", "today". */
function parseTyped(text: string): string | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  const today = new Date();
  if (t === "today") return toIsoDate(today);
  if (t === "tomorrow") return toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1));
  if (t === "yesterday") return toIsoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1));
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return isNaN(d.getTime()) ? null : toIsoDate(d);
  }
  const d = new Date(text);
  return isNaN(d.getTime()) ? null : toIsoDate(d);
}

export function DatePicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (iso: string | null) => void;
}) {
  const selected = value ? parseIsoDate(value) : null;
  const [month, setMonth] = useState(() => {
    const base = selected ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [text, setText] = useState(value ? formatDate(value) : "");
  const todayIso = toIsoDate(new Date());

  const days = useMemo(() => {
    const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
    return Array.from({ length: 42 }, (_, i) =>
      new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
    );
  }, [month]);

  const shift = (delta: number) =>
    setMonth((m) => new Date(m.getFullYear(), m.getMonth() + delta, 1));

  return (
    <div className="w-[248px] p-2">
      <Input
        autoFocus
        value={text}
        placeholder="Type a date…"
        className="mb-2 h-8"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            onChange(parseTyped(text));
          }
        }}
      />
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-sm font-medium">{monthFmt.format(month)}</span>
        <div className="flex">
          <Button variant="ghost" size="icon" className="size-7" onClick={() => shift(-1)}>
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon" className="size-7" onClick={() => shift(1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1">
            {d}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-px">
        {days.map((d) => {
          const iso = toIsoDate(d);
          const outside = d.getMonth() !== month.getMonth();
          return (
            <button
              key={iso}
              type="button"
              onClick={() => onChange(iso)}
              className={cn(
                "h-8 rounded-md text-[13px] tabular-nums hover:bg-accent",
                outside && "text-muted-foreground/50",
                iso === todayIso && "font-semibold text-sky-600 dark:text-sky-400",
                iso === value && "bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between border-t pt-2">
        <Button variant="ghost" size="sm" className="h-7" onClick={() => onChange(todayIso)}>
          Today
        </Button>
        <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => onChange(null)}>
          Clear
        </Button>
      </div>
    </div>
  );
}
