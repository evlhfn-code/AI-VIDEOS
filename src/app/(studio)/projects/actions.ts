"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionFailure, invalidRequest } from "@/server/action-result";
import { requireUser } from "@/server/auth";
import { createEpisode } from "@/server/services/episodes";
import { createProject, setProjectStatus, updateProject } from "@/server/services/projects";
import { isUuid } from "@/shared/ids";
import {
  createEpisodeSchema,
  createProjectSchema,
  type FormState,
  formErrorState,
  formValues,
  updateProjectSchema,
} from "@/shared/schemas";

const PROJECT_FIELDS = ["title", "concept", "logline", "genre", "targetDurationS", "tone", "budget"] as const;
const EPISODE_FIELDS = ["title", "synopsis", "targetDurationS"] as const;

function readProjectFields(formData: FormData) {
  return Object.fromEntries(PROJECT_FIELDS.map((key) => [key, formData.get(key)]));
}

export async function createProjectAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  const values = formValues(formData, PROJECT_FIELDS);
  const parsed = createProjectSchema.safeParse(readProjectFields(formData));
  if (!parsed.success) return formErrorState(parsed.error, values);

  let projectId: string;
  try {
    projectId = (await createProject(ctx.supabase, parsed.data)).id;
  } catch (error) {
    return actionFailure(error, "Could not create the project.", values);
  }
  revalidatePath("/", "layout");
  redirect(`/projects/${projectId}`);
}

export async function updateProjectAction(projectId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  if (!isUuid(projectId)) return invalidRequest;
  const values = formValues(formData, PROJECT_FIELDS);
  const parsed = updateProjectSchema.safeParse(readProjectFields(formData));
  if (!parsed.success) return formErrorState(parsed.error, values);

  try {
    await updateProject(ctx.supabase, projectId, parsed.data);
  } catch (error) {
    return actionFailure(error, "Could not save the project.", values);
  }
  revalidatePath("/", "layout");
  redirect(`/projects/${projectId}`);
}

/** Archive or restore. Archiving hides a project from active lists and keeps all of its data. */
export async function setProjectStatusAction(
  projectId: string,
  status: "active" | "archived",
  _prev: FormState,
  _formData: FormData,
): Promise<FormState> {
  const ctx = await requireUser();
  if (!isUuid(projectId) || (status !== "active" && status !== "archived")) return invalidRequest;
  try {
    await setProjectStatus(ctx.supabase, projectId, status);
  } catch (error) {
    return actionFailure(error, "Could not update the project.");
  }
  revalidatePath("/", "layout");
  return { ok: true, message: status === "archived" ? "Project archived." : "Project restored." };
}

export async function createEpisodeAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireUser();
  const values = formValues(formData, EPISODE_FIELDS);
  const parsed = createEpisodeSchema.safeParse({
    projectId: formData.get("projectId"),
    title: formData.get("title"),
    synopsis: formData.get("synopsis"),
    targetDurationS: formData.get("targetDurationS"),
  });
  if (!parsed.success) return formErrorState(parsed.error, values);

  let episodeId: string;
  try {
    episodeId = (await createEpisode(ctx.supabase, parsed.data)).id;
  } catch (error) {
    return actionFailure(error, "Could not create the episode.", values);
  }
  revalidatePath("/", "layout");
  redirect(`/episodes/${episodeId}`);
}
