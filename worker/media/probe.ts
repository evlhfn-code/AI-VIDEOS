import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { Json } from "@/shared/database.types";
import { NonRetryableError } from "../errors";

const execFileAsync = promisify(execFile);

export type ProbedKind = "image" | "video" | "audio";

export interface MediaInfo {
  /** Display dimensions: already swapped for video recorded rotated (phone footage). */
  width: number | null;
  height: number | null;
  durationMs: number | null;
  /** Technical details kept in `assets.metadata.media` for later quality checks. */
  media: { [key: string]: Json };
}

/** Runs ffprobe on a local file and returns its parsed JSON output. */
export async function runFfprobe(
  file: string,
  opts: { ffprobePath: string; signal?: AbortSignal; timeoutMs?: number },
): Promise<unknown> {
  try {
    const { stdout } = await execFileAsync(
      opts.ffprobePath,
      ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file],
      { signal: opts.signal, timeout: opts.timeoutMs ?? 60_000, maxBuffer: 10 * 1024 * 1024 },
    );
    return JSON.parse(stdout);
  } catch (error) {
    if (opts.signal?.aborted) throw opts.signal.reason ?? error;
    const err = error as NodeJS.ErrnoException & { stderr?: string; killed?: boolean };
    // A missing binary is a worker setup problem, not a problem with the file: keep it retryable.
    if (err.code === "ENOENT") throw new Error(`ffprobe was not found at "${opts.ffprobePath}".`);
    if (err.killed) throw new Error("ffprobe timed out reading the file.");
    const detail = err.stderr?.trim().split("\n").at(-1);
    throw new NonRetryableError(`The file could not be read as media${detail ? `: ${detail}` : "."}`);
  }
}

const streamSchema = z.object({
  codec_type: z.string().optional(),
  codec_name: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  avg_frame_rate: z.string().optional(),
  r_frame_rate: z.string().optional(),
  sample_rate: z.string().optional(),
  channels: z.number().int().optional(),
  duration: z.string().optional(),
  disposition: z.object({ attached_pic: z.number().optional() }).optional(),
  tags: z.record(z.string(), z.string()).optional(),
  side_data_list: z.array(z.object({ rotation: z.number().optional() })).optional(),
});

const probeSchema = z.object({
  streams: z.array(streamSchema).default([]),
  format: z
    .object({
      format_name: z.string().optional(),
      duration: z.string().optional(),
      bit_rate: z.string().optional(),
    })
    .optional(),
});

type Stream = z.infer<typeof streamSchema>;

/**
 * Turns ffprobe output into the fields stored on an asset. Throws a NonRetryableError when the
 * file has no stream of the kind it was uploaded as (a text file renamed to .mp4, say).
 */
export function parseProbe(output: unknown, kind: ProbedKind): MediaInfo {
  const parsed = probeSchema.safeParse(output);
  if (!parsed.success) throw new NonRetryableError("ffprobe returned output in an unexpected shape.");
  const { streams, format } = parsed.data;

  // Cover art in audio files shows up as a video stream marked attached_pic; it is not footage.
  const visual = streams.find((s) => s.codec_type === "video" && s.disposition?.attached_pic !== 1 && s.width && s.height);
  const audio = streams.find((s) => s.codec_type === "audio");

  if (kind === "image" && !visual) throw new NonRetryableError("No image data was found in the file.");
  if (kind === "video" && !visual) throw new NonRetryableError("No video stream was found in the file.");
  if (kind === "audio" && !audio) throw new NonRetryableError("No audio stream was found in the file.");

  const rotation = kind === "audio" || !visual ? 0 : rotationOf(visual);
  const quarterTurn = rotation === 90 || rotation === 270;
  const useVisual = kind !== "audio" && visual;
  const width = useVisual ? (quarterTurn ? visual.height! : visual.width!) : null;
  const height = useVisual ? (quarterTurn ? visual.width! : visual.height!) : null;

  // Still images report the length of a single frame; that is not a duration.
  const seconds = kind === "image" ? NaN : Number.parseFloat(format?.duration ?? (useVisual ? visual.duration : audio?.duration) ?? "");
  const durationMs = Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null;

  const bitRate = Number.parseInt(format?.bit_rate ?? "", 10);
  return {
    width,
    height,
    durationMs,
    media: {
      container: format?.format_name ?? null,
      bitRate: Number.isFinite(bitRate) ? bitRate : null,
      video: useVisual
        ? {
            codec: visual.codec_name ?? null,
            codedWidth: visual.width!,
            codedHeight: visual.height!,
            rotation,
            fps: kind === "video" ? frameRate(visual.avg_frame_rate) ?? frameRate(visual.r_frame_rate) : null,
          }
        : null,
      audio:
        audio && kind !== "image"
          ? {
              codec: audio.codec_name ?? null,
              sampleRate: Number.parseInt(audio.sample_rate ?? "", 10) || null,
              channels: audio.channels ?? null,
            }
          : null,
    },
  };
}

/** Clockwise display rotation in degrees (0, 90, 180 or 270). */
export function rotationOf(stream: Pick<Stream, "side_data_list" | "tags">): number {
  // ffprobe 5+ reports a display matrix rotation (counter-clockwise, so negated); older builds a tag.
  const fromMatrix = stream.side_data_list?.find((d) => typeof d.rotation === "number")?.rotation;
  const raw = fromMatrix !== undefined ? -fromMatrix : Number.parseFloat(stream.tags?.rotate ?? "0");
  if (!Number.isFinite(raw)) return 0;
  const quarter = Math.round(raw / 90) * 90;
  return ((quarter % 360) + 360) % 360;
}

/** "30000/1001" → 29.97; "0/0" or garbage → null. */
export function frameRate(value: string | undefined): number | null {
  if (!value) return null;
  const [num, den] = value.split("/").map(Number);
  if (!Number.isFinite(num) || !Number.isFinite(den) || !den || num <= 0) return null;
  return Math.round((num / den) * 1000) / 1000;
}
