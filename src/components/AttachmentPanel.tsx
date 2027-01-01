import { useState, type RefObject } from "react";
import { ExternalLink, ImagePlus, LoaderCircle, Plus, Replace, Trash } from "lucide-react";
import { AttachmentThumb } from "@/components/grid/FileCell";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fileIcon, formatBytes, isViewableImage, kindLabel, useAssetUrl } from "@/lib/attachments";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGrid, type PanelTarget } from "@/store/useGrid";

function openExternally(file: Attachment) {
  api.openAttachment(file.path).catch((e) => useGrid.getState().reportError(e));
}

function Placeholder({ file, reason }: { file: Attachment; reason: string }) {
  const Icon = fileIcon(file);
  return (
    <div className="flex max-w-full flex-col items-center gap-3 text-center">
      <Icon className="size-14 text-muted-foreground/60" strokeWidth={1.25} />
      <p className="text-sm text-muted-foreground">{reason}</p>
    </div>
  );
}

/** Shows the cell's image. Files added before cells took only images get a placeholder. */
function Viewer({ file }: { file: Attachment }) {
  const image = isViewableImage(file);
  const asset = useAssetUrl(image ? file.path : null);
  const [broken, setBroken] = useState(false);
  const src = asset.src ?? undefined;

  if (!image) return <Placeholder file={file} reason="This isn't an image. Open it externally, or replace it with an image." />;
  if (asset.failed || broken)
    return <Placeholder file={file} reason="This image couldn't be loaded. It may be missing from the attachments folder." />;
  if (!src) return <LoaderCircle className="size-6 animate-spin text-muted-foreground" />;
  return (
    <img
      src={src}
      alt={file.name}
      draggable={false}
      className="max-h-full max-w-full object-contain shadow-sm"
      onError={() => setBroken(true)}
    />
  );
}

/** Side panel body for an image cell: view, open, add, replace, remove. */
export function AttachmentPanel({
  target,
  rowIndex,
  colIndex,
  panelRef,
}: {
  target: PanelTarget;
  rowIndex: number;
  colIndex: number;
  panelRef: RefObject<HTMLElement | null>;
}) {
  const { rowId, columnId } = target;
  const files = useGrid((s) => s.attachmentsAt(rowId, columnId));
  const isDropTarget = useGrid(
    (s) => !!s.dropTarget && s.dropTarget.row === rowIndex && s.dropTarget.col === colIndex,
  );
  const index = Math.max(0, Math.min(target.fileIndex ?? 0, files.length - 1));
  const file = files.at(index);

  // Adding, replacing or removing swaps out the button that was just used;
  // keep focus in the panel so its keyboard shortcuts still work.
  const holdFocus = () => panelRef.current?.focus({ preventScroll: true });

  const pick = () => {
    holdFocus();
    void useGrid.getState().pickFile(rowIndex, columnId);
  };

  const remove = (f: Attachment) => {
    holdFocus();
    useGrid.getState().removeAttachment(rowId, columnId, f.id);
  };

  if (rowIndex < 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">
        This row isn't in the current view.
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {file ? (
        <>
          <div className="shrink-0 border-b px-4 py-3">
            <div className="truncate text-sm font-medium" title={file.name}>
              {file.name}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">
              {kindLabel(file)} · {formatBytes(file.size)}
              {files.length > 1 && ` · ${index + 1} of ${files.length}`}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Button variant="outline" size="sm" onClick={() => openExternally(file)}>
                <ExternalLink />
                Open externally
              </Button>
              {/* A cell now holds one image, so replacing swaps out all of them. */}
              <Button variant="outline" size="sm" onClick={pick}>
                <Replace />
                {files.length > 1 ? "Replace all…" : "Replace…"}
              </Button>
              <Button variant="outline" size="sm" className="hover:text-destructive" onClick={() => remove(file)}>
                <Trash />
                Remove
              </Button>
            </div>
          </div>
          {files.length > 1 && (
            <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b px-4 py-2">
              {files.map((f, i) => (
                <button
                  key={f.id}
                  type="button"
                  title={f.name}
                  aria-label={f.name}
                  aria-pressed={i === index}
                  className={cn("shrink-0 rounded-[5px] p-0.5", i === index && "ring-2 ring-cell-selected")}
                  onClick={() => useGrid.getState().showPanelFile(i)}
                >
                  <AttachmentThumb file={f} className="size-9" />
                </button>
              ))}
            </div>
          )}
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-muted/40 p-3">
            {/* Remount per cell and file so load errors and players reset. */}
            <Viewer key={`${rowId}:${file.id}`} file={file} />
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
          <ImagePlus className="size-10 text-muted-foreground/50" strokeWidth={1.25} />
          <p className="text-sm text-muted-foreground">No image yet</p>
          <Button data-panel-focus variant="outline" size="sm" onClick={pick}>
            <Plus />
            Add image…
          </Button>
          <p className="text-xs text-muted-foreground">or drag an image here from your file manager</p>
        </div>
      )}
      {isDropTarget && (
        <div className="pointer-events-none absolute inset-1 rounded-md border-2 border-dashed border-cell-selected bg-cell-selected/10" />
      )}
    </div>
  );
}
