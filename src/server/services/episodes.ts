import "server-only";
import type { CreateEpisodeInput } from "@/shared/schemas";
import type { Database } from "@/shared/database.types";
import type { AppSupabaseClient } from "../supabase/server";

export type EpisodeRow = Database["public"]["Tables"]["episodes"]["Row"];
export type StageRow = Database["public"]["Tables"]["pipeline_stages"]["Row"];
export type EpisodeProgressRow = Database["public"]["Views"]["episode_progress"]["Row"];

export interface EpisodeWithProgress extends EpisodeRow {
  progress: EpisodeProgressRow | null;
}

export async function listEpisodes(supabase: AppSupabaseClient, projectId: string): Promise<EpisodeWithProgress[]> {
  const [episodes, progress] = await Promise.all([
    supabase.from("episodes").select("*").eq("project_id", projectId).order("number"),
    supabase.from("episode_progress").select("*").eq("project_id", projectId),
  ]);
  if (episodes.error) throw new Error(`Could not load episodes: ${episodes.error.message}`);
  if (progress.error) throw new Error(`Could not load progress: ${progress.error.message}`);
  const byEpisode = new Map(progress.data.map((p) => [p.episode_id, p]));
  return episodes.data.map((e) => ({ ...e, progress: byEpisode.get(e.id) ?? null }));
}

export async function getEpisode(
  supabase: AppSupabaseClient,
  episodeId: string,
): Promise<{ episode: EpisodeRow; stages: StageRow[] } | null> {
  const [episode, stages] = await Promise.all([
    supabase.from("episodes").select("*").eq("id", episodeId).maybeSingle(),
    supabase.from("pipeline_stages").select("*").eq("episode_id", episodeId).order("position"),
  ]);
  if (episode.error) throw new Error(`Could not load episode: ${episode.error.message}`);
  if (stages.error) throw new Error(`Could not load stages: ${stages.error.message}`);
  if (!episode.data) return null;
  return { episode: episode.data, stages: stages.data };
}

export async function createEpisode(supabase: AppSupabaseClient, input: CreateEpisodeInput): Promise<EpisodeRow> {
  // `number` is assigned by the database trigger; the cast satisfies the generated Insert type,
  // which marks it required because the column is NOT NULL.
  const { data, error } = await supabase
    .from("episodes")
    .insert({
      project_id: input.projectId,
      title: input.title,
      synopsis: input.synopsis,
      target_duration_s: input.targetDurationS,
    } as Database["public"]["Tables"]["episodes"]["Insert"])
    .select("*")
    .single();
  if (error) throw new Error(`Could not create episode: ${error.message}`);
  return data;
}
