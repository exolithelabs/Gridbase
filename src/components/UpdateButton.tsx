import { useState } from "react";
import { Download } from "lucide-react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

export function UpdateButton() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      if (update) {
        if (!window.confirm("Install the update and restart Gridbase? Finish any edits first.")) return;
        setStatus("Downloading update…");
        await update.downloadAndInstall();
        setStatus("Update installed. Restarting…");
        await relaunch();
      } else {
        setStatus("Checking for updates…");
        const result = await check();
        setUpdate(result);
        setStatus(result ? `Version ${result.version} is available.` : "You're up to date.");
      }
    } catch (error) {
      setStatus(`Update failed: ${String(error)}`);
    } finally { setBusy(false); }
  }
  return <div className="px-2 py-1">
    <button type="button" disabled={busy} onClick={() => void run()} className="flex h-8 w-full items-center gap-2 rounded-md text-sm text-muted-foreground hover:text-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-ring"><Download className="size-4" />{update ? "Install update" : "Check for updates"}</button>
    {status && <p role="status" className="break-words text-xs text-muted-foreground">{status}</p>}
  </div>;
}
