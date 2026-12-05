import { z } from "zod";

/** Shape the worker writes to `assets.metadata.media` (see worker/media/probe.ts). */
const mediaSchema = z.object({
  video: z
    .object({
      codec: z.string().nullable().optional(),
      fps: z.number().nullable().optional(),
      rotation: z.number().optional(),
    })
    .nullable()
    .optional(),
  audio: z
    .object({
      codec: z.string().nullable().optional(),
      sampleRate: z.number().nullable().optional(),
      channels: z.number().nullable().optional(),
    })
    .nullable()
    .optional(),
});

export interface MediaSummary {
  /** e.g. "h264 · 24 fps · rotated 90°" */
  video: string | null;
  /** e.g. "aac · 48 kHz · stereo" */
  audio: string | null;
}

/** Human-readable codec lines from an asset's metadata, or null if it was never analysed. */
export function summarizeMedia(metadata: unknown): MediaSummary | null {
  if (!metadata || typeof metadata !== "object" || !("media" in metadata)) return null;
  const parsed = mediaSchema.safeParse(metadata.media);
  if (!parsed.success) return null;
  const { video, audio } = parsed.data;

  const videoParts = video
    ? [video.codec, video.fps ? `${formatNumber(video.fps)} fps` : null, video.rotation ? `rotated ${video.rotation}°` : null]
    : [];
  const audioParts = audio
    ? [audio.codec, audio.sampleRate ? `${formatNumber(audio.sampleRate / 1000)} kHz` : null, channelLabel(audio.channels)]
    : [];
  const join = (parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ") || null;
  return { video: join(videoParts), audio: join(audioParts) };
}

function channelLabel(channels: number | null | undefined): string | null {
  if (!channels) return null;
  if (channels === 1) return "mono";
  if (channels === 2) return "stereo";
  return `${channels} channels`;
}

function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 }).format(n);
}
