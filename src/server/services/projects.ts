import "server-only";
import type { CreateProjectInput, UpdateProjectInput } from "@/shared/schemas";
import type { Database } from "@/shared/database.types";
import type { AppSupabaseClient } from "../supabase/server";

export type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];

export interface ProjectSummary extends ProjectRow {
  episodeCount: number;
  assetCount: number;
}

export async function listProjects(
  supabase: AppSupabaseClient,
  opts: { status?: ProjectRow["status"]; limit?: number } = {},
): Promise<ProjectSummary[]> {
  let query = supabase
    .from("projects")
    .select("*, episodes(count), assets!assets_project_id_fkey(count)")
    .order("updated_at", { ascending: false })
    .limit(opts.limit ?? 200);
  if (opts.status) query = query.eq("status", opts.status);
  const { data, error } = await query;
  if (error) throw new Error(`Could not load projects: ${error.message}`);
  return data.map(({ episodes, assets, ...project }) => ({
    ...project,
    episodeCount: episodes[0]?.count ?? 0,
    assetCount: assets[0]?.count ?? 0,
  }));
}

export async function getProject(supabase: AppSupabaseClient, projectId: string): Promise<ProjectRow | null> {
  const { data, error } = await supabase.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (error) throw new Error(`Could not load project: ${error.message}`);
  return data;
}

export async function createProject(supabase: AppSupabaseClient, input: CreateProjectInput): Promise<ProjectRow> {
  const { data, error } = await supabase
    .from("projects")
    .insert({
      title: input.title,
      concept: input.concept,
      genre: input.genre,
      target_duration_s: input.targetDurationS,
      tone: input.tone,
      budget_usd_micros: input.budget,
    })
    .select("*")
    .single();
  if (error) throw new Error(`Could not create project: ${error.message}`);
  return data;
}

export async function updateProject(
  supabase: AppSupabaseClient,
  projectId: string,
  input: UpdateProjectInput,
): Promise<ProjectRow> {
  const { data, error } = await supabase
    .from("projects")
    .update({
      title: input.title,
      concept: input.concept,
      genre: input.genre,
      target_duration_s: input.targetDurationS,
      tone: input.tone,
      logline: input.logline,
      budget_usd_micros: input.budget,
    })
    .eq("id", projectId)
    .select("*")
    .single();
  if (error) throw new Error(`Could not update project: ${error.message}`);
  return data;
}

/** Projects are archived, not deleted, from the UI: archiving keeps every asset and episode. */
export async function setProjectStatus(
  supabase: AppSupabaseClient,
  projectId: string,
  status: ProjectRow["status"],
): Promise<void> {
  const { error } = await supabase.from("projects").update({ status }).eq("id", projectId);
  if (error) throw new Error(`Could not update project: ${error.message}`);
}
