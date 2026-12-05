import { X } from "lucide-react";
import { optionColorClass } from "@/lib/columns";
import type { SelectOption } from "@/lib/types";
import { cn } from "@/lib/utils";

export function OptionBadge({
  option,
  onRemove,
  className,
}: {
  option: SelectOption;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 max-w-full shrink-0 items-center gap-0.5 truncate rounded-[4px] px-1.5 text-[12.5px] leading-5 whitespace-nowrap",
        optionColorClass[option.color] ?? optionColorClass.gray,
        className,
      )}
    >
      <span className="truncate">{option.name}</span>
      {onRemove && (
        <button
          type="button"
          tabIndex={-1}
          className="-mr-0.5 rounded-sm opacity-60 hover:opacity-100"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}
