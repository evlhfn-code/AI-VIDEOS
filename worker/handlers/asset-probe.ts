import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Json } from "@/shared/database.types";
import { isProbeable } from "@/shared/storage";
import { NonRetryableError } from "../errors";
import { downloadToFile } from "../media/download";
import { parseProbe, runFfprobe, type ProbedKind } from "../media/probe";
import type { JobHandler } from "../types";

/** Statuses an analysis may move to ready. Anything else was changed by the user meanwhile. */
const ANALYSABLE = ["pending", "failed"] as const;

/**
 * asset.probe: download an uploaded image, video or audio file, hash it, read its dimensions and
 * duration with ffprobe, and mark the asset ready. Idempotent: running it again recomputes and
 * rewrites the same fields.
 */
export const assetProbe: JobHandler<"asset.probe"> = {
  async run({ job, payload, admin, signal, config, report, logger }) {
    const { data: asset, error } = await admin.from("assets").select("*").eq("id", payload.assetId).maybeSingle();
    if (error) throw new Error(`Could not load the asset: ${error.message}`);
    if (!asset) return { skipped: "asset_deleted" };
    // The service role bypasses RLS, so check ownership explicitly.
    if (asset.owner_id !== job.owner_id) throw new NonRetryableError("The asset belongs to a different user than the job.");
    if (!isProbeable(asset.kind)) throw new NonRetryableError(`${asset.kind} files are not analysed.`);
    if (!(ANALYSABLE as readonly string[]).includes(asset.status)) return { skipped: `asset_${asset.status}` };

    const dir = await mkdtemp(join(tmpdir(), "storyforge-probe-"));
    try {
      await report(10, "Downloading");
      const file = join(dir, "source");
      const { bytes, sha256 } = await downloadToFile(admin, { bucket: asset.storage_bucket, path: asset.storage_path }, file, signal);

      await report(60, "Reading media");
      const info = parseProbe(await runFfprobe(file, { ffprobePath: config.ffprobePath, signal }), asset.kind as ProbedKind);

      await report(90, "Saving");
      const metadata = isObject(asset.metadata) ? asset.metadata : {};
      const { data: saved, error: saveError } = await admin
        .from("assets")
        .update({
          status: "ready",
          width: info.width,
          height: info.height,
          duration_ms: info.durationMs,
          checksum_sha256: sha256,
          size_bytes: bytes,
          job_id: job.id,
          metadata: { ...metadata, media: info.media },
        })
        .eq("id", asset.id)
        .in("status", [...ANALYSABLE])
        .select("id");
      if (saveError) throw new Error(`Could not save the analysis: ${saveError.message}`);
      if (saved.length === 0) {
        logger.info({ assetId: asset.id }, "asset changed during analysis; result not saved");
        return { skipped: "asset_changed" };
      }
      return { width: info.width, height: info.height, durationMs: info.durationMs, sha256, bytes };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },

  async onFailed({ job, payload, admin }) {
    // Stop showing "Analysing…" once no further attempt will run.
    const { error } = await admin
      .from("assets")
      .update({ status: "failed", job_id: job.id })
      .eq("id", payload.assetId)
      .eq("owner_id", job.owner_id)
      .eq("status", "pending");
    if (error) throw new Error(`Could not mark the asset as failed: ${error.message}`);
  },
};

function isObject(value: Json): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
