import { UUID_PATTERN } from "./ids";
import type { AssetKind } from "./domain";

/** Storage conventions for the private `assets` bucket. Client-safe. */

export const ASSET_BUCKET = "assets";

/** Upload size cap, matching the bucket's file_size_limit (500 MiB). */
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

/**
 * Accepted image types. SVG is deliberately excluded: it can carry script, and the pipeline only
 * consumes raster images. Must stay in step with the bucket's allowed_mime_types (migration).
 */
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const ALLOWED_DOCUMENT_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "application/json",
  "text/vtt",
  "application/x-subrip",
]);

/** "Text/Plain; charset=UTF-8" → "text/plain". */
export function normalizeMime(mime: string): string {
  return mime.split(";")[0].trim().toLowerCase();
}

/** Types browsers often leave blank (File.type === ""), recognised by extension. */
const MIME_BY_EXTENSION: Record<string, string> = {
  md: "text/markdown",
  markdown: "text/markdown",
  srt: "application/x-subrip",
  vtt: "text/vtt",
  txt: "text/plain",
  json: "application/json",
};

/** The browser-reported type, or a fallback from the extension when the browser gave none. */
export function inferMime(filename: string, reported: string): string {
  const normalized = normalizeMime(reported);
  if (normalized) return normalized;
  const ext = /\.([A-Za-z0-9]{1,10})$/.exec(filename)?.[1].toLowerCase();
  return (ext && MIME_BY_EXTENSION[ext]) || "application/octet-stream";
}

export function isAllowedMime(mime: string): boolean {
  const m = normalizeMime(mime);
  return (
    ALLOWED_IMAGE_MIMES.has(m) ||
    m.startsWith("video/") ||
    m.startsWith("audio/") ||
    ALLOWED_DOCUMENT_MIMES.has(m)
  );
}

export function kindFromMime(mime: string): AssetKind {
  const m = normalizeMime(mime);
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (ALLOWED_DOCUMENT_MIMES.has(m)) return "document";
  return "other";
}

/** Media the worker can analyse with ffprobe. */
export function isProbeable(kind: AssetKind): boolean {
  return kind === "image" || kind === "video" || kind === "audio";
}

/** Lower-case extension without the dot, restricted to a safe character set. */
export function safeExtension(filename: string): string {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(filename);
  return match ? match[1].toLowerCase() : "bin";
}

const UUID = UUID_PATTERN;
const ASSET_PATH = new RegExp(
  `^(${UUID})/(unsorted|${UUID})/(image|video|audio|document|other)/(${UUID})\\.([a-z0-9]{1,10})$`,
);

export interface AssetPathParts {
  ownerId: string;
  projectId: string | null;
  kind: AssetKind;
  assetId: string;
  extension: string;
}

/**
 * Object path for an asset: `<owner>/<project|unsorted>/<kind>/<assetId>.<ext>`.
 * The first segment must be the owner id — storage RLS policies depend on it. The project segment
 * records where the file was uploaded; moving an asset to another project later does not move it.
 */
export function buildAssetPath(parts: AssetPathParts): string {
  const { ownerId, projectId, kind, assetId, extension } = parts;
  return `${ownerId}/${projectId ?? "unsorted"}/${kind}/${assetId}.${extension}`;
}

/** Strict inverse of buildAssetPath. Returns null for anything that is not a well-formed path. */
export function parseAssetPath(path: string): AssetPathParts | null {
  const match = ASSET_PATH.exec(path);
  if (!match) return null;
  const [, ownerId, project, kind, assetId, extension] = match;
  return {
    ownerId,
    projectId: project === "unsorted" ? null : project,
    kind: kind as AssetKind,
    assetId,
    extension,
  };
}

export function normalizeTags(input: string): string[] {
  const tags = input
    .split(",")
    .map((t) =>
      t
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "")
        .replace(/-{2,}/g, "-")
        .slice(0, 40)
        .replace(/^-+|-+$/g, ""),
    )
    .filter((t) => t.length > 0);
  return [...new Set(tags)].slice(0, 20);
}
