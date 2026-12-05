import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { LoaderCircle, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

// WebKitGTK has no built-in PDF viewer, so PDFs are rendered with pdf.js.
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

type Doc = pdfjs.PDFDocumentProxy;

/** Renders one page once it scrolls near the viewport. */
function Page({ doc, number, width }: { doc: Doc; number: number; width: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setVisible(true), {
      rootMargin: "600px 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || width <= 0) return;
    let cancelled = false;
    let task: ReturnType<pdfjs.PDFPageProxy["render"]> | undefined;
    void doc.getPage(number).then((page) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      const dpr = window.devicePixelRatio || 1;
      const viewport = page.getViewport({ scale: (width / base.width) * dpr });
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      task = page.render({ canvas, viewport });
      task.promise.catch(() => {});
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number, width, visible]);

  return (
    <canvas
      ref={canvasRef}
      className="block bg-white shadow-sm"
      style={{ width, height: width * ratio }}
      aria-label={`Page ${number}`}
    />
  );
}

export default function PdfViewer({ path }: { path: string }) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [boxWidth, setBoxWidth] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let task: pdfjs.PDFDocumentLoadingTask | undefined;
    let cancelled = false;
    api
      .readAttachment(path)
      .then((buf) => {
        if (cancelled) return null;
        task = pdfjs.getDocument({ data: new Uint8Array(buf) });
        return task.promise;
      })
      .then((d) => {
        if (d && !cancelled) setDoc(d);
      })
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
      // Destroying the loading task also destroys the document and its worker port.
      void task?.destroy();
    };
  }, [path]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit to width (capped for readability), then apply zoom.
  const pageWidth = Math.max(200, Math.min(boxWidth - 48, 900) * zoom);

  return (
    <div className="flex h-full w-full flex-col">
      <div ref={boxRef} className="min-h-0 flex-1 overflow-auto">
        {error ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Couldn't open this PDF: {error}</p>
        ) : !doc ? (
          <div className="flex h-full items-center justify-center">
            <LoaderCircle className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 py-4" style={{ minWidth: pageWidth + 48 }}>
            {Array.from({ length: doc.numPages }, (_, i) => (
              <Page key={i} doc={doc} number={i + 1} width={pageWidth} />
            ))}
          </div>
        )}
      </div>
      {doc && (
        <div className="mx-auto mt-2 flex items-center gap-1 rounded-full border bg-background px-2 py-1 text-xs shadow-sm">
          <Button variant="ghost" size="icon" className="size-6" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}>
            <Minus />
          </Button>
          <span className="w-10 text-center tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button variant="ghost" size="icon" className="size-6" title="Zoom in" onClick={() => setZoom((z) => Math.min(3, z + 0.25))}>
            <Plus />
          </Button>
          <span className="pl-1 text-muted-foreground tabular-nums">
            {doc.numPages} {doc.numPages === 1 ? "page" : "pages"}
          </span>
        </div>
      )}
    </div>
  );
}
