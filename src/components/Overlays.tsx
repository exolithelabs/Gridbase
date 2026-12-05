import { useEffect } from "react";
import { CircleAlert, LoaderCircle, X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useGrid } from "@/store/useGrid";

export function ConfirmDialog() {
  const confirm = useGrid((s) => s.confirm);
  const close = useGrid((s) => s.closeConfirm);
  return (
    <AlertDialog open={!!confirm} onOpenChange={(open) => !open && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
          {confirm?.description && <AlertDialogDescription>{confirm.description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() => {
              confirm?.onConfirm();
              close();
            }}
          >
            {confirm?.confirmLabel ?? "Confirm"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function ErrorToast() {
  const error = useGrid((s) => s.error);
  const clear = useGrid((s) => s.clearError);
  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clear, 6000);
    return () => clearTimeout(t);
  }, [error, clear]);
  if (!error) return null;
  return (
    <div className="fixed right-4 bottom-12 z-50 flex max-w-sm items-start gap-2 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-lg animate-in fade-in slide-in-from-bottom-2">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1 break-words">{error}</span>
      <button type="button" className="text-muted-foreground hover:text-foreground" onClick={clear}>
        <X className="size-4" />
      </button>
    </div>
  );
}

export function BusyIndicator() {
  const busy = useGrid((s) => s.busy);
  if (!busy) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/40 backdrop-blur-[1px]">
      <div className="flex items-center gap-2 rounded-lg border bg-popover px-4 py-3 text-sm shadow-lg">
        <LoaderCircle className="size-4 animate-spin" />
        {busy}
      </div>
    </div>
  );
}
