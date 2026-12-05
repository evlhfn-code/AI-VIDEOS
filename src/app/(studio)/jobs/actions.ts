"use server";

import { revalidatePath } from "next/cache";
import { actionFailure, invalidRequest } from "@/server/action-result";
import { requireUser } from "@/server/auth";
import { cancelJob, retryJob } from "@/server/services/jobs";
import { isUuid } from "@/shared/ids";
import type { FormState } from "@/shared/schemas";

export async function cancelJobAction(jobId: string, _prev: FormState, _formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  if (!isUuid(jobId)) return invalidRequest;
  try {
    await cancelJob(ctx.user.id, jobId);
  } catch (error) {
    return actionFailure(error, "Could not cancel the job.");
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Cancelled." };
}

export async function retryJobAction(jobId: string, _prev: FormState, _formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  if (!isUuid(jobId)) return invalidRequest;
  try {
    await retryJob(ctx.user.id, jobId);
  } catch (error) {
    return actionFailure(error, "Could not retry the job.");
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Queued again." };
}
