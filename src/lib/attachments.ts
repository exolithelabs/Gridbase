import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileMusic,
  FilePlay,
  FileSpreadsheet,
  FileText,
  type LucideIcon,
} from "lucide-react";
import type { Attachment } from "./types";

// Absolute folder that attachment paths are relative to (set at startup).
// Kept on globalThis too: a dev hot reload re-runs this module, and the store
// (which carries over) won't call setAttachmentsRoot again.
const g = globalThis as { __gridbaseAttachmentsRoot?: string };
let root = g.__gridbaseAttachmentsRoot ?? "";

export function setAttachmentsRoot(dir: string) {
  root = dir.replace(/[\\/]+$/, "");
  g.__gridbaseAttachmentsRoot = root;
}

/** URL the webview can load an attachment from (Tauri asset protocol). */
export function assetUrl(relPath: string) {
  return convertFileSrc(`${root}/${relPath}`);
}

/**
 * WebKit only lets pages on a custom scheme (the bundled app's tauri://
 * origin) display images and media from another custom scheme like asset://.
 * Under `tauri dev` the page is served from http://localhost, so <img>/<video>
 * pointing at asset:// URLs are refused even though fetch() gets the bytes.
 * In that case attachments are fetched and shown through blob: URLs.
 */
function needsBlobUrl(url: string) {
  return /^https?:$/.test(location.protocol) && !/^https?:/.test(url);
}

async function fetchBlobUrl(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return URL.createObjectURL(await res.blob());
}

// Thumbnails are small and reused while scrolling, so their blob URLs are
// cached (bounded; the oldest are revoked).
const THUMB_CACHE_SIZE = 400;
const thumbCache = new Map<string, Promise<string>>();

function cachedBlobUrl(url: string) {
  let hit = thumbCache.get(url);
  if (hit) {
    thumbCache.delete(url);
    thumbCache.set(url, hit); // most recently used
    return hit;
  }
  hit = fetchBlobUrl(url);
  hit.catch(() => thumbCache.delete(url));
  thumbCache.set(url, hit);
  if (thumbCache.size > THUMB_CACHE_SIZE) {
    const [oldest, p] = thumbCache.entries().next().value!;
    thumbCache.delete(oldest);
    void p.then(URL.revokeObjectURL, () => {});
  }
  return hit;
}

/**
 * A displayable URL for an attachment file: the asset URL directly when the
 * webview allows it, otherwise a blob: URL. `failed` is set when the file
 * can't be loaded (e.g. missing). Pass `cache` for small, reused files.
 */
export function useAssetUrl(relPath: string | null | undefined, { cache = false } = {}) {
  const [state, setState] = useState<{ src: string | null; failed: boolean }>({ src: null, failed: false });
  useEffect(() => {
    if (!relPath) {
      setState({ src: null, failed: false });
      return;
    }
    const url = assetUrl(relPath);
    if (!needsBlobUrl(url)) {
      setState({ src: url, failed: false });
      return;
    }
    let cancelled = false;
    let owned: string | null = null;
    setState({ src: null, failed: false });
    const load = cache ? cachedBlobUrl(url) : fetchBlobUrl(url);
    load.then(
      (blobUrl) => {
        if (!cache) owned = blobUrl;
        if (cancelled) {
          if (owned) URL.revokeObjectURL(owned);
        } else setState({ src: blobUrl, failed: false });
      },
      () => !cancelled && setState({ src: null, failed: true }),
    );
    return () => {
      cancelled = true;
      if (owned) URL.revokeObjectURL(owned);
    };
  }, [relPath, cache]);
  return state;
}

/** Extensions offered by the file picker; the backend accepts the same image types. */
export const IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg", "ico"];

// Image formats the webview can decode itself.
const VIEWABLE_IMAGE = /^image\/(png|jpe?g|pjpeg|gif|webp|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon)$/;

/**
 * Whether the side panel can show the file. Cells only take images now, but
 * older cells may still hold other files; those are opened externally.
 */
export function isViewableImage(a: Attachment) {
  return VIEWABLE_IMAGE.test(a.mime);
}

/** File to show as a grid thumbnail: the generated thumbnail, or an SVG itself. */
export function thumbnailPath(a: Attachment): string | null {
  if (a.thumb) return a.thumb;
  if (a.mime === "image/svg+xml") return a.path;
  return null;
}

export function extension(name: string) {
  const i = name.lastIndexOf(".");
  return i > 0 && i < name.length - 1 ? name.slice(i + 1).toUpperCase() : "";
}

export function fileIcon(a: Attachment): LucideIcon {
  const { mime } = a;
  const ext = extension(a.name).toLowerCase();
  if (mime.startsWith("image/")) return FileImage;
  if (mime.startsWith("video/")) return FilePlay;
  if (mime.startsWith("audio/")) return FileMusic;
  if (mime === "application/pdf") return FileText;
  if (/zip|tar|gzip|x-7z|rar|bzip|xz/.test(mime) || ["zip", "tar", "gz", "7z", "rar", "xz", "bz2"].includes(ext))
    return FileArchive;
  if (/spreadsheet|excel|csv/.test(mime) || ["csv", "tsv", "xlsx", "xls", "ods"].includes(ext)) return FileSpreadsheet;
  if (
    /json|javascript|typescript|xml|x-sh|x-python/.test(mime) ||
    ["js", "ts", "tsx", "json", "py", "rs", "go", "sh", "html", "css", "sql", "toml", "yaml", "yml"].includes(ext)
  )
    return FileCode;
  if (mime.startsWith("text/") || /document|msword|rtf|opendocument\.text/.test(mime)) return FileText;
  return File;
}

/** Short label for the kind of file, e.g. "PDF", "PNG", "Video". */
export function kindLabel(a: Attachment) {
  return extension(a.name) || (a.mime.split("/")[0] ?? "File").replace(/^\w/, (c) => c.toUpperCase());
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}
