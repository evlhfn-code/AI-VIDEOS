import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type { AdminSupabaseClient } from "@/server/supabase/admin";
import { NonRetryableError } from "../errors";

export interface Downloaded {
  bytes: number;
  sha256: string;
}

/**
 * Streams a Storage object to a local file, hashing it on the way, so even a 500 MB video never
 * sits in memory. Uses a short-lived signed URL rather than the SDK's download(), which buffers
 * the whole object.
 */
export async function downloadToFile(
  admin: AdminSupabaseClient,
  object: { bucket: string; path: string },
  dest: string,
  signal: AbortSignal,
): Promise<Downloaded> {
  const { data, error } = await admin.storage.from(object.bucket).createSignedUrl(object.path, 300);
  if (error || !data) {
    if (isNotFound(error)) throw new NonRetryableError("The file is missing from storage.");
    throw new Error(`Could not get a download link: ${error?.message ?? "no URL returned"}`);
  }

  const response = await fetch(data.signedUrl, { signal });
  if (response.status === 404) throw new NonRetryableError("The file is missing from storage.");
  if (!response.ok || !response.body) throw new Error(`Storage download failed with HTTP ${response.status}.`);

  const hash = createHash("sha256");
  let bytes = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk);
      bytes += chunk.length;
      callback(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body as NodeReadableStream), meter, createWriteStream(dest), { signal });
  return { bytes, sha256: hash.digest("hex") };
}

function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { status?: number; statusCode?: string | number; message?: string };
  return e.status === 404 || String(e.statusCode) === "404" || /not.?found/i.test(e.message ?? "");
}
