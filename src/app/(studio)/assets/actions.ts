"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { idempotencyKeys } from "@/pipeline/jobs";
import { actionFailure, invalidRequest } from "@/server/action-result";
import { requireUser } from "@/server/auth";
import { logger } from "@/server/logger";
import { createUploadIntent, deleteAsset, finalizeUpload, updateAsset } from "@/server/services/assets";
import { enqueueJob, getJobByKey, retryJob } from "@/server/services/jobs";
import { getProject } from "@/server/services/projects";
import { isUuid } from "@/shared/ids";
import {
  type FormState,
  finalizeUploadSchema,
  formErrorState,
  formValues,
  updateAssetSchema,
  uploadIntentSchema,
} from "@/shared/schemas";
import { isProbeable, normalizeTags } from "@/shared/storage";

export type PrepareUploadResult =
  | { ok: true; assetId: string; path: string; token: string }
  | { ok: false; message: string };

/** Step 1 of an upload, called from the browser uploader. Returns a signed upload token. */
export async function prepareUploadAction(input: unknown): Promise<PrepareUploadResult> {
  const ctx = await requireUser();
  const parsed = uploadIntentSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "This file cannot be uploaded." };
  try {
    if (parsed.data.projectId && !(await getProject(ctx.supabase, parsed.data.projectId))) {
      return { ok: false, message: "That project no longer exists." };
    }
    return { ok: true, ...(await createUploadIntent(ctx, parsed.data)) };
  } catch (error) {
    logger.error({ err: error }, "could not prepare upload");
    return { ok: false, message: "Could not prepare the upload. Try again." };
  }
}

export type FinalizeUploadResult = { ok: true; assetId: string; analysisQueued: boolean } | { ok: false; message: string };

/** Step 2, after the bytes reached Storage: register the asset and queue media analysis. */
export async function finalizeUploadAction(input: unknown): Promise<FinalizeUploadResult> {
  const ctx = await requireUser();
  const parsed = finalizeUploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "The upload could not be registered." };
  try {
    const { asset, analysisQueued } = await finalizeUpload(ctx, parsed.data);
    revalidatePath("/", "layout");
    return { ok: true, assetId: asset.id, analysisQueued };
  } catch (error) {
    logger.error({ err: error }, "could not finalize upload");
    return { ok: false, message: error instanceof Error ? error.message : "The upload could not be registered." };
  }
}

export async function updateAssetAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  const values = formValues(formData, ["title", "tags", "projectId"]);
  const parsed = updateAssetSchema.safeParse({
    assetId: formData.get("assetId"),
    title: formData.get("title"),
    tags: formData.get("tags") ?? "",
    projectId: formData.get("projectId") ?? "",
  });
  if (!parsed.success) return formErrorState(parsed.error, values);

  const tags = normalizeTags(parsed.data.tags);
  try {
    await updateAsset(ctx.supabase, parsed.data.assetId, {
      title: parsed.data.title,
      tags,
      projectId: parsed.data.projectId,
    });
  } catch (error) {
    return actionFailure(error, "Could not save the asset.", values);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved.", values: { ...values, tags: tags.join(", ") } };
}

export async function deleteAssetAction(assetId: string, _prev: FormState, _formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  if (!isUuid(assetId)) return invalidRequest;
  try {
    await deleteAsset(ctx.supabase, assetId);
  } catch (error) {
    return actionFailure(error, "Could not delete the asset.");
  }
  revalidatePath("/", "layout");
  redirect("/assets");
}

/**
 * Re-run media analysis for an asset whose analysis failed or never got queued. Uses the same
 * idempotency key as the upload, so it either retries the existing job or creates it once.
 */
export async function reanalyseAssetAction(assetId: string, _prev: FormState, _formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  if (!isUuid(assetId)) return invalidRequest;
  try {
    const { data: asset, error } = await ctx.supabase
      .from("assets")
      .select("id, kind, status, project_id")
      .eq("id", assetId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!asset) return { ok: false, message: "Asset not found." };
    if (!isProbeable(asset.kind)) return { ok: false, message: "Only image, video and audio files are analysed." };
    if (asset.status !== "pending" && asset.status !== "failed") {
      return { ok: false, message: "This asset has already been analysed." };
    }

    const key = idempotencyKeys.assetProbe(asset.id);
    const job = await getJobByKey(ctx.supabase, key);
    if (!job) {
      await enqueueJob(ctx.user.id, "asset.probe", { assetId: asset.id }, { idempotencyKey: key, projectId: asset.project_id });
    } else if (job.status === "failed" || job.status === "cancelled") {
      await retryJob(ctx.user.id, job.id);
    } else if (job.status === "completed") {
      return { ok: false, message: "Analysis already finished for this file." };
    } else {
      return { ok: true, message: "Analysis is already queued." };
    }
  } catch (error) {
    return actionFailure(error, "Could not queue the analysis.");
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Analysis queued. Track it on the Jobs page." };
}
