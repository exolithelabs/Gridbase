import { lazy, Suspense, useState, type RefObject } from "react";
import { ExternalLink, LoaderCircle, Paperclip, Plus, Replace, Trash } from "lucide-react";
import { AttachmentThumb } from "@/components/grid/FileCell";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { fileIcon, formatBytes, kindLabel, previewKind, useAssetUrl } from "@/lib/attachments";
import type { Attachment } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useGrid, type PanelTarget } from "@/store/useGrid";

// pdf.js is large; load it only when a PDF is opened.
const PdfViewer = lazy(() => import("./PdfViewer"));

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

/**
 * Media doesn't autoplay: the panel follows the selection, so moving through
 * rows would start every video along the way.
 */
function Viewer({ file }: { file: Attachment }) {
  const kind = previewKind(file);
  // pdf.js reads PDFs over IPC itself; other kinds load through the asset protocol.
  const media = kind === "image" || kind === "video" || kind === "audio";
  const asset = useAssetUrl(media ? file.path : null);
  const [broken, setBroken] = useState(false);
  const src = asset.src ?? undefined;

  if (asset.failed || broken)
    return <Placeholder file={file} reason="This file couldn't be loaded. It may be missing from the attachments folder." />;
  if (media && !src) return <LoaderCircle className="size-6 animate-spin text-muted-foreground" />;
  const onMediaError = () => setBroken(true);
  switch (kind) {
    case "image":
      return (
        <img
          src={src}
          alt={file.name}
          draggable={false}
          className="max-h-full max-w-full object-contain shadow-sm"
          onError={onMediaError}
        />
      );
    case "video":
      return <video src={src} controls className="max-h-full max-w-full rounded-md bg-black" onError={onMediaError} />;
    case "audio":
      return (
        <div className="flex w-full max-w-md flex-col items-center gap-4">
          <Placeholder file={file} reason={kindLabel(file)} />
          <audio src={src} controls className="w-full" onError={onMediaError} />
        </div>
      );
    case "pdf":
      return (
        <Suspense fallback={<LoaderCircle className="size-6 animate-spin text-muted-foreground" />}>
          <PdfViewer path={file.path} />
        </Suspense>
      );
    default:
      return <Placeholder file={file} reason="There's no preview for this kind of file." />;
  }
}

/** Side panel body for an attachment cell: view, open, add, replace, remove. */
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
              {/* A cell now holds one file, so replacing swaps out all of them. */}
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
          <Paperclip className="size-10 text-muted-foreground/50" strokeWidth={1.25} />
          <p className="text-sm text-muted-foreground">No file yet</p>
          <Button data-panel-focus variant="outline" size="sm" onClick={pick}>
            <Plus />
            Add file…
          </Button>
          <p className="text-xs text-muted-foreground">or drag a file here from your file manager</p>
        </div>
      )}
      {isDropTarget && (
        <div className="pointer-events-none absolute inset-1 rounded-md border-2 border-dashed border-cell-selected bg-cell-selected/10" />
      )}
    </div>
  );
}
