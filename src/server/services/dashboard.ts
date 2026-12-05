import "server-only";
import type { Database } from "@/shared/database.types";
import type { EpisodeStatus, JobStatus, StageStatus } from "@/shared/domain";
import type { AppSupabaseClient } from "../supabase/server";
import { withSignedUrls, type AssetWithUrl } from "./assets";
import type { JobRow } from "./jobs";
import { listProjects, type ProjectSummary } from "./projects";
import { getUsageSummary, type UsageSummary } from "./usage";

type EpisodeRow = Database["public"]["Tables"]["episodes"]["Row"];
type ProgressRow = Database["public"]["Views"]["episode_progress"]["Row"];
type StatsRow = Database["public"]["Views"]["workspace_stats"]["Row"];

export interface ProductionItem {
  episode: EpisodeRow;
  projectTitle: string;
  progress: ProgressRow | null;
}

export interface WorkspaceStats {
  projects: number;
  activeProjects: number;
  episodes: number;
  assets: number;
  storageBytes: number;
  activeJobs: number;
  failedJobs: number;
}

export interface DashboardData {
  stats: WorkspaceStats;
  recentProjects: ProjectSummary[];
  activeProductions: ProductionItem[];
  completedEpisodes: ProductionItem[];
  episodesByStatus: Record<EpisodeStatus, number>;
  stagesByStatus: Record<StageStatus, number>;
  jobsByStatus: Record<JobStatus, number>;
  failedJobs: JobRow[];
  usage: UsageSummary;
  recentAssets: AssetWithUrl[];
}

function unwrap<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Could not load ${what}: ${result.error.message}`);
  if (result.data === null) throw new Error(`Could not load ${what}: no data`);
  return result.data;
}

export function toWorkspaceStats(row: StatsRow | null): WorkspaceStats {
  return {
    projects: row?.project_count ?? 0,
    activeProjects: row?.active_project_count ?? 0,
    episodes: row?.episode_count ?? 0,
    assets: row?.asset_count ?? 0,
    storageBytes: row?.storage_bytes ?? 0,
    activeJobs: row?.active_job_count ?? 0,
    failedJobs: row?.failed_job_count ?? 0,
  };
}

/** Fold status_counts rows into complete per-entity records (missing statuses count as 0). */
export function foldStatusCounts(rows: { entity: string | null; status: string | null; count: number | null }[]) {
  const episodes: Record<EpisodeStatus, number> = {
    draft: 0,
    in_production: 0,
    awaiting_approval: 0,
    completed: 0,
    failed: 0,
    archived: 0,
  };
  const stages: Record<StageStatus, number> = {
    pending: 0,
    queued: 0,
    processing: 0,
    awaiting_approval: 0,
    completed: 0,
    failed: 0,
    cancelled: 0,
  };
  const jobs: Record<JobStatus, number> = { queued: 0, processing: 0, completed: 0, failed: 0, cancelled: 0 };
  for (const row of rows) {
    const n = row.count ?? 0;
    if (row.entity === "episode" && row.status && row.status in episodes) episodes[row.status as EpisodeStatus] = n;
    if (row.entity === "stage" && row.status && row.status in stages) stages[row.status as StageStatus] = n;
    if (row.entity === "job" && row.status && row.status in jobs) jobs[row.status as JobStatus] = n;
  }
  return { episodes, stages, jobs };
}

/** Everything the dashboard shows, read in parallel as the signed-in user (RLS applies). */
export async function getDashboardData(supabase: AppSupabaseClient): Promise<DashboardData> {
  const [projects, stats, statusCounts, productions, completed, failedJobs, assets, usage] = await Promise.all([
    listProjects(supabase, { status: "active", limit: 6 }),
    supabase.from("workspace_stats").select("*").maybeSingle(),
    supabase.from("status_counts").select("*"),
    supabase
      .from("episodes")
      .select("*, projects(title)")
      .in("status", ["in_production", "awaiting_approval", "failed"])
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("episodes")
      .select("*, projects(title)")
      .eq("status", "completed")
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase.from("jobs").select("*").eq("status", "failed").order("updated_at", { ascending: false }).limit(5),
    supabase.from("assets").select("*").neq("status", "archived").order("created_at", { ascending: false }).limit(8),
    getUsageSummary(supabase, { days: 30 }),
  ]);

  if (stats.error) throw new Error(`Could not load workspace stats: ${stats.error.message}`);
  const productionRows = unwrap(productions, "active productions");
  const completedRows = unwrap(completed, "completed episodes");

  const episodeIds = [...productionRows, ...completedRows].map((e) => e.id);
  const progressRows =
    episodeIds.length === 0
      ? []
      : unwrap(await supabase.from("episode_progress").select("*").in("episode_id", episodeIds), "progress");
  const progressByEpisode = new Map(progressRows.map((p) => [p.episode_id, p]));

  const toItem = ({ projects: project, ...episode }: (typeof productionRows)[number]): ProductionItem => ({
    episode,
    projectTitle: project?.title ?? "Untitled project",
    progress: progressByEpisode.get(episode.id) ?? null,
  });

  const folded = foldStatusCounts(unwrap(statusCounts, "status counts"));

  return {
    stats: toWorkspaceStats(stats.data),
    recentProjects: projects,
    activeProductions: productionRows.map(toItem),
    completedEpisodes: completedRows.map(toItem),
    episodesByStatus: folded.episodes,
    stagesByStatus: folded.stages,
    jobsByStatus: folded.jobs,
    failedJobs: unwrap(failedJobs, "failed jobs"),
    usage,
    recentAssets: await withSignedUrls(supabase, unwrap(assets, "assets")),
  };
}
