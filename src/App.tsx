import { useEffect } from "react";
import { LoaderCircle, Plus, Sheet } from "lucide-react";
import { Grid } from "@/components/grid/Grid";
import { BusyIndicator, ConfirmDialog, ErrorToast } from "@/components/Overlays";
import { Sidebar } from "@/components/Sidebar";
import { SidePanel } from "@/components/SidePanel";
import { SEARCH_INPUT_ID, Toolbar } from "@/components/Toolbar";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGrid } from "@/store/useGrid";

function isEditable(el: EventTarget | null) {
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

function EmptyState() {
  const createTable = useGrid((s) => s.createTable);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <div className="mb-1 flex size-9 items-center justify-center rounded-md border bg-muted text-muted-foreground">
        <Sheet aria-hidden className="size-[18px]" />
      </div>
      <p className="text-sm font-semibold tracking-tight">No tables yet</p>
      <p className="text-xs text-muted-foreground">Create a table to start organizing data.</p>
      <Button size="sm" className="mt-1" onClick={() => void createTable()}>
        <Plus />
        New table
      </Button>
    </div>
  );
}

export default function App() {
  const ready = useGrid((s) => s.ready);
  const activeTableId = useGrid((s) => s.activeTableId);

  // Keyed on `ready` rather than run once: if the store is ever recreated
  // (e.g. a dev hot reload) it starts unready and must be initialized again.
  useEffect(() => {
    if (!ready) void useGrid.getState().init();
  }, [ready]);

  useEffect(() => {
    // Hide the webview's native context menu outside text fields.
    const onContextMenu = (e: MouseEvent) => {
      if (!isEditable(e.target)) e.preventDefault();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        const el = document.getElementById(SEARCH_INPUT_ID) as HTMLInputElement | null;
        el?.focus();
        el?.select();
      }
    };
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <TooltipProvider>
      <div className="flex h-full">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          {!ready ? (
            <div role="status" aria-label="Loading Gridbase" className="flex flex-1 items-center justify-center text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
            </div>
          ) : activeTableId == null ? (
            <EmptyState />
          ) : (
            <>
              <Toolbar />
              <Grid key={activeTableId} />
            </>
          )}
        </main>
        <SidePanel />
      </div>
      <ConfirmDialog />
      <ErrorToast />
      <BusyIndicator />
    </TooltipProvider>
  );
}
