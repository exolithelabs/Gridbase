import { useState } from "react";
import { Plus } from "lucide-react";
import { fileIcon, formatBytes, kindLabel, thumbnailPath, useAssetUrl } from "@/lib/attachments";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Square thumbnail, or a file-type icon when there's no image to show. */
export function AttachmentThumb({ file, className }: { file: Attachment; className?: string }) {
  const path = thumbnailPath(file);
  const { src, failed } = useAssetUrl(path, { cache: true });
  const [broken, setBroken] = useState(false);
  const Icon = fileIcon(file);
  if (path && !failed && !broken && !src) {
    // Still loading (blob fallback in dev): keep the slot so the cell doesn't jump.
    return <span className={cn("shrink-0 rounded-[3px] border bg-muted", className)} />;
  }
  return src && !failed && !broken ? (
    <img
      src={src}
      alt=""
      decoding="async"
      draggable={false}
      onError={() => setBroken(true)}
      className={cn("shrink-0 rounded-[3px] border bg-muted object-cover", className)}
    />
  ) : (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[3px] border bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-[60%]" strokeWidth={1.75} />
    </span>
  );
}

/**
 * Compact cell contents: image thumbnails and file badges. Elements carry
 * `data-attachment` (index) / `data-add-file` so GridCell's mouse handler can
 * route clicks without each chip owning handlers.
 */
export function FileCellDisplay({ files }: { files: Attachment[] }) {
  const single = files.length === 1;
  return (
    <>
      <span className="flex min-w-0 items-center gap-1 overflow-hidden">
        {files.map((f, i) => {
          const hasThumb = !!thumbnailPath(f);
          if (hasThumb && !single) {
            return (
              <span key={f.id} data-attachment={i} title={f.name} className="cursor-pointer">
                <AttachmentThumb file={f} className="size-6 hover:ring-2 hover:ring-ring/50" />
              </span>
            );
          }
          const Icon = fileIcon(f);
          return (
            <span
              key={f.id}
              data-attachment={i}
              title={`${f.name} · ${formatBytes(f.size)}`}
              className="inline-flex h-6 min-w-0 shrink-0 cursor-pointer items-center gap-1 rounded-[4px] border bg-muted/60 px-1.5 text-xs hover:bg-accent"
              style={single ? { flexShrink: 1 } : undefined}
            >
              {hasThumb ? (
                <AttachmentThumb file={f} className="-ml-1 size-[22px] border-0" />
              ) : (
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className={cn("truncate", !single && "max-w-[7rem]")}>
                {single ? f.name : kindLabel(f)}
              </span>
            </span>
          );
        })}
      </span>
      {!files.length && (
        <button
          type="button"
          tabIndex={-1}
          data-add-file
          title="Add image"
          className="ml-auto hidden size-5 shrink-0 items-center justify-center rounded border bg-background text-muted-foreground shadow-xs group-hover/cell:flex hover:text-foreground"
        >
          <Plus className="size-3" />
        </button>
      )}
    </>
  );
}
