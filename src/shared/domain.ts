import type { Database } from "./database.types";

/**
 * Client-safe domain vocabulary: enum values, labels and the pipeline stage catalogue.
 * Enum values mirror the Postgres enums in supabase/migrations; tests assert they stay in sync.
 */

type Enums = Database["public"]["Enums"];

export type Genre = Enums["genre"];
export type ProjectStatus = Enums["project_status"];
export type EpisodeStatus = Enums["episode_status"];
export type StageKey = Enums["pipeline_stage_key"];
export type StageStatus = Enums["stage_status"];
export type JobStatus = Enums["job_status"];
export type AssetKind = Enums["asset_kind"];
export type AssetRole = Enums["asset_role"];
export type AssetStatus = Enums["asset_status"];

export const GENRES = [
  { value: "overpowered_protagonist", label: "Overpowered protagonist" },
  { value: "fantasy", label: "Fantasy" },
  { value: "dark_fantasy", label: "Dark fantasy" },
  { value: "supernatural", label: "Supernatural" },
  { value: "revenge", label: "Revenge" },
  { value: "reincarnation", label: "Reincarnation" },
  { value: "psychological_horror", label: "Psychological horror" },
  { value: "mystery", label: "Mystery" },
  { value: "science_fiction", label: "Science fiction" },
  { value: "action", label: "Action" },
  { value: "comedy", label: "Comedy" },
] as const satisfies readonly { value: Genre; label: string }[];

export const TARGET_DURATIONS = [30, 45, 60, 90] as const;
export type TargetDuration = (typeof TARGET_DURATIONS)[number];

export function genreLabel(genre: Genre): string {
  return GENRES.find((g) => g.value === genre)?.label ?? genre;
}

export type StagePhase = "story" | "design" | "generation" | "post";

export interface StageDefinition {
  key: StageKey;
  label: string;
  phase: StagePhase;
  description: string;
  /** Stage parks in `awaiting_approval` until a person approves its output. */
  approvalGate: boolean;
  /**
   * Stage calls paid providers. Its spending is gated by the cost-approval policy in
   * docs/PIPELINE.md: an estimate is shown and approved before any paid call is made.
   */
  paid: boolean;
  /** Roadmap milestone in which this stage becomes runnable. */
  milestone: number;
}

/** The 17 production stages, in pipeline order. Order matches the Postgres enum. */
export const STAGES: readonly StageDefinition[] = [
  { key: "concept", label: "Concept", phase: "story", description: "Capture and sharpen the premise.", approvalGate: false, paid: false, milestone: 2 },
  { key: "story_development", label: "Story development", phase: "story", description: "World rules, power system, protagonist, beats.", approvalGate: false, paid: true, milestone: 2 },
  { key: "script_generation", label: "Script", phase: "story", description: "Timed narration and dialogue for the target duration.", approvalGate: false, paid: true, milestone: 2 },
  { key: "script_approval", label: "Script approval", phase: "story", description: "Review and approve the script.", approvalGate: true, paid: false, milestone: 2 },
  { key: "character_generation", label: "Characters", phase: "design", description: "Character sheets and reference images.", approvalGate: false, paid: true, milestone: 3 },
  { key: "character_approval", label: "Character approval", phase: "design", description: "Lock character references for consistency.", approvalGate: true, paid: false, milestone: 3 },
  { key: "storyboarding", label: "Storyboard", phase: "design", description: "Scenes, camera, lighting and prompts.", approvalGate: false, paid: true, milestone: 3 },
  { key: "storyboard_approval", label: "Storyboard approval", phase: "design", description: "Review and approve every scene.", approvalGate: true, paid: false, milestone: 3 },
  { key: "image_generation", label: "Scene images", phase: "generation", description: "Keyframes from approved references.", approvalGate: false, paid: true, milestone: 3 },
  { key: "image_approval", label: "Image approval", phase: "generation", description: "Pick or regenerate keyframes.", approvalGate: true, paid: false, milestone: 3 },
  { key: "video_generation", label: "Animation", phase: "generation", description: "Image-to-video clips per scene.", approvalGate: false, paid: true, milestone: 4 },
  { key: "voice_generation", label: "Voice", phase: "generation", description: "Narration and character dialogue.", approvalGate: false, paid: true, milestone: 4 },
  { key: "sound_design", label: "Sound design", phase: "generation", description: "Music, ambience and effects.", approvalGate: false, paid: true, milestone: 4 },
  { key: "video_assembly", label: "Assembly", phase: "post", description: "Timeline, captions, transitions.", approvalGate: false, paid: false, milestone: 5 },
  { key: "quality_control", label: "Quality control", phase: "post", description: "Automated checks and production report.", approvalGate: false, paid: false, milestone: 6 },
  { key: "final_render", label: "Render", phase: "post", description: "1080×1920 H.264 render.", approvalGate: false, paid: false, milestone: 5 },
  { key: "export", label: "Export", phase: "post", description: "Deliverable MP4 ready to download.", approvalGate: false, paid: false, milestone: 5 },
];

export const STAGE_BY_KEY: Readonly<Record<StageKey, StageDefinition>> = Object.fromEntries(
  STAGES.map((s) => [s.key, s]),
) as Record<StageKey, StageDefinition>;

export const PHASE_LABELS: Record<StagePhase, string> = {
  story: "Story",
  design: "Design",
  generation: "Generation",
  post: "Post-production",
};

export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  pending: "Not started",
  queued: "Queued",
  processing: "Processing",
  awaiting_approval: "Awaiting approval",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const JOB_STATUS_LABELS: Record<JobStatus, string> = {
  queued: "Queued",
  processing: "Processing",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export const EPISODE_STATUS_LABELS: Record<EpisodeStatus, string> = {
  draft: "Draft",
  in_production: "In production",
  awaiting_approval: "Awaiting approval",
  completed: "Completed",
  failed: "Failed",
  archived: "Archived",
};

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  pending: "Analysing",
  ready: "Ready",
  approved: "Approved",
  rejected: "Rejected",
  archived: "Archived",
  failed: "Analysis failed",
};

export const ASSET_KINDS = [
  { value: "image", label: "Images" },
  { value: "video", label: "Video" },
  { value: "audio", label: "Audio" },
  { value: "document", label: "Documents" },
  { value: "other", label: "Other" },
] as const satisfies readonly { value: AssetKind; label: string }[];

export const ASSET_ROLE_LABELS: Record<AssetRole, string> = {
  upload: "Upload",
  character_reference: "Character reference",
  environment_reference: "Environment reference",
  scene_image: "Scene image",
  scene_clip: "Scene clip",
  narration: "Narration",
  dialogue: "Dialogue",
  sfx: "Sound effect",
  music: "Music",
  ambience: "Ambience",
  subtitles: "Subtitles",
  final_render: "Final render",
  thumbnail: "Thumbnail",
  other: "Other",
};

/** Roles a user may pick when uploading; generated roles are set by the pipeline. */
export const UPLOAD_ROLES = [
  "upload",
  "character_reference",
  "environment_reference",
  "music",
  "sfx",
  "ambience",
  "other",
] as const satisfies readonly AssetRole[];

/** Progress through the pipeline as a 0–1 fraction. */
export function stageProgress(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, completed / total));
}
