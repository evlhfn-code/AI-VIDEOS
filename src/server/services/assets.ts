import "server-only";
import { randomUUID } from "node:crypto";
import { idempotencyKeys } from "@/pipeline/jobs";
import type { Database } from "@/shared/database.types";
import type { FinalizeUploadInput, UploadIntentInput } from "@/shared/schemas";
import {
  ASSET_BUCKET,
  buildAssetPath,
  isProbeable,
  kindFromMime,
  normalizeMime,
  parseAssetPath,
  safeExtension,
} from "@/shared/storage";
import type { AuthedContext } from "../auth";
import { logger } from "../logger";
import type { AppSupabaseClient } from "../supabase/server";
import { enqueueJob } from "./jobs";

export type AssetRow = Database["public"]["Tables"]["assets"]["Row"];
export type AssetWithUrl = AssetRow & { url: string | null };

const SIGNED_URL_TTL_SECONDS = 60 * 60;

export interface UploadIntent {
  assetId: string;
  path: string;
  token: string;
}

/**
 * Step 1 of an upload: reserve an asset id and a storage path inside the user's namespace, and
 * return a signed upload token. The browser uploads the bytes straight to Storage, so large
 * video files never pass through the Next.js server.
 */
export async function createUploadIntent(ctx: AuthedContext, input: UploadIntentInput): Promise<UploadIntent> {
  const assetId = randomUUID();
  const path = buildAssetPath({
    ownerId: ctx.user.id,
    projectId: input.projectId,
    kind: kindFromMime(input.mimeType),
    assetId,
    extension: safeExtension(input.filename),
  });
  const { data, error } = await ctx.supabase.storage.from(ASSET_BUCKET).createSignedUploadUrl(path);
  if (error) throw new Error(`Could not prepare upload: ${error.message}`);
  return { assetId, path, token: data.token };
}

export interface FinalizeResult {
  asset: AssetRow;
  /** False when the file was registered but media analysis could not be queued (retryable). */
  analysisQueued: boolean;
}

/**
 * Step 2: after the browser finished uploading, register the asset. Size and content type are
 * read back from Storage rather than trusted from the client. Media files get an `asset.probe`
 * job that fills in dimensions, duration and checksum. Safe to call twice for the same upload.
 */
export async function finalizeUpload(ctx: AuthedContext, input: FinalizeUploadInput): Promise<FinalizeResult> {
  const parts = parseAssetPath(input.path);
  if (
    !parts ||
    parts.ownerId !== ctx.user.id ||
    parts.assetId !== input.assetId ||
    parts.projectId !== input.projectId
  ) {
    throw new Error("Upload path does not match this upload.");
  }

  const existing = await ctx.supabase.from("assets").select("*").eq("id", input.assetId).maybeSingle();
  if (existing.error) throw new Error(`Could not check for an existing asset: ${existing.error.message}`);
  if (existing.data) {
    return { asset: existing.data, analysisQueued: await queueProbeIfPending(ctx.user.id, existing.data) };
  }

  const folder = input.path.slice(0, input.path.lastIndexOf("/"));
  const filename = input.path.slice(input.path.lastIndexOf("/") + 1);
  const { data: listing, error: listError } = await ctx.supabase.storage
    .from(ASSET_BUCKET)
    .list(folder, { search: filename, limit: 1 });
  if (listError) throw new Error(`Could not verify upload: ${listError.message}`);
  const object = listing?.find((o) => o.name === filename);
  if (!object) throw new Error("The upload did not reach storage. Try again.");

  const size = Number(object.metadata?.size ?? 0);
  const storedMime = normalizeMime(String(object.metadata?.mimetype ?? input.mimeType));
  const kind = kindFromMime(storedMime);

  const { data: asset, error } = await ctx.supabase
    .from("assets")
    .insert({
      id: input.assetId,
      project_id: input.projectId,
      kind,
      role: input.role,
      source: "upload",
      status: isProbeable(kind) ? "pending" : "ready",
      title: input.title,
      storage_bucket: ASSET_BUCKET,
      storage_path: input.path,
      mime_type: storedMime,
      size_bytes: size,
    })
    .select("*")
    .single();
  if (error) {
    // A concurrent finalize for the same upload won the race: return its row.
    if (error.code === "23505") {
      const again = await ctx.supabase.from("assets").select("*").eq("id", input.assetId).single();
      if (again.data) return { asset: again.data, analysisQueued: await queueProbeIfPending(ctx.user.id, again.data) };
    }
    throw new Error(`Could not register asset: ${error.message}`);
  }

  return { asset, analysisQueued: await queueProbeIfPending(ctx.user.id, asset) };
}

/**
 * Queue media analysis for a pending asset. Idempotent: the job's key is derived from the asset
 * id, so repeated calls never create duplicate jobs. Returns false (and logs) if queueing failed;
 * the asset page offers "Analyse again" for that case.
 */
export async function queueProbeIfPending(ownerId: string, asset: AssetRow): Promise<boolean> {
  if (asset.status !== "pending") return true;
  try {
    await enqueueJob(ownerId, "asset.probe", { assetId: asset.id }, {
      idempotencyKey: idempotencyKeys.assetProbe(asset.id),
      projectId: asset.project_id,
    });
    return true;
  } catch (error) {
    logger.error({ err: error, assetId: asset.id }, "could not queue asset analysis");
    return false;
  }
}

export interface AssetFilter {
  kind?: AssetRow["kind"];
  projectId?: string | "unsorted";
  query?: string;
  tag?: string;
  limit?: number;
}

export async function listAssets(supabase: AppSupabaseClient, filter: AssetFilter = {}): Promise<AssetWithUrl[]> {
  let query = supabase
    .from("assets")
    .select("*")
    .neq("status", "archived")
    .order("created_at", { ascending: false })
    .limit(filter.limit ?? 120);
  if (filter.kind) query = query.eq("kind", filter.kind);
  if (filter.projectId === "unsorted") query = query.is("project_id", null);
  else if (filter.projectId) query = query.eq("project_id", filter.projectId);
  if (filter.query) query = query.ilike("title", `%${filter.query.replace(/[\\%_*]/g, "\\$&")}%`);
  if (filter.tag) query = query.contains("tags", [filter.tag]);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load assets: ${error.message}`);
  return withSignedUrls(supabase, data);
}

/** Attach short-lived signed URLs for previewable assets (one batched Storage call). */
export async function withSignedUrls(supabase: AppSupabaseClient, assets: AssetRow[]): Promise<AssetWithUrl[]> {
  const previewable = assets.filter((a) => isProbeable(a.kind));
  if (previewable.length === 0) return assets.map((a) => ({ ...a, url: null }));
  const { data, error } = await supabase.storage
    .from(ASSET_BUCKET)
    .createSignedUrls(
      previewable.map((a) => a.storage_path),
      SIGNED_URL_TTL_SECONDS,
    );
  if (error) throw new Error(`Could not sign asset URLs: ${error.message}`);
  const urls = new Map(data.filter((d) => d.path && d.signedUrl).map((d) => [d.path, d.signedUrl]));
  return assets.map((a) => ({ ...a, url: urls.get(a.storage_path) ?? null }));
}

export async function getAsset(supabase: AppSupabaseClient, assetId: string): Promise<AssetWithUrl | null> {
  const { data, error } = await supabase.from("assets").select("*").eq("id", assetId).maybeSingle();
  if (error) throw new Error(`Could not load asset: ${error.message}`);
  if (!data) return null;
  const [withUrl] = await withSignedUrls(supabase, [data]);
  return withUrl;
}

export async function updateAsset(
  supabase: AppSupabaseClient,
  assetId: string,
  patch: { title: string; tags: string[]; projectId: string | null },
): Promise<void> {
  const { error, count } = await supabase
    .from("assets")
    .update({ title: patch.title, tags: patch.tags, project_id: patch.projectId }, { count: "exact" })
    .eq("id", assetId);
  if (error) throw new Error(`Could not update asset: ${error.message}`);
  if (count === 0) throw new Error("Asset not found.");
}

/**
 * Permanently delete an asset and its file. Approved assets are protected (also enforced by RLS):
 * storyboards and renders may reference them. The row is deleted first, so a failure can at worst
 * leave an orphaned file — never a record pointing at a missing file.
 */
export async function deleteAsset(supabase: AppSupabaseClient, assetId: string): Promise<void> {
  const { data: asset, error } = await supabase
    .from("assets")
    .select("id, status, storage_bucket, storage_path")
    .eq("id", assetId)
    .maybeSingle();
  if (error) throw new Error(`Could not load asset: ${error.message}`);
  if (!asset) throw new Error("Asset not found.");
  if (asset.status === "approved") throw new Error("Approved assets cannot be deleted.");

  const { error: rowError, count } = await supabase.from("assets").delete({ count: "exact" }).eq("id", asset.id);
  if (rowError) throw new Error(`Could not delete asset: ${rowError.message}`);
  if (count === 0) throw new Error("Asset could not be deleted.");

  const { error: storageError } = await supabase.storage.from(asset.storage_bucket).remove([asset.storage_path]);
  if (storageError) {
    logger.warn({ err: storageError, path: asset.storage_path }, "asset row deleted but file removal failed");
  }
}
