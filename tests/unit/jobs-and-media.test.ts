import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { JOB_DEFINITIONS, JOB_TYPES, idempotencyKeys, isJobType, jobLabel, jobSubject, parseJobPayload } from "@/pipeline/jobs";
import { summarizeMedia } from "@/shared/media";
import { ProviderError } from "@/providers/types";
import { NonRetryableError, ShutdownError, isRetryable } from "../../worker/errors";
import { frameRate, parseProbe, rotationOf } from "../../worker/media/probe";

describe("job registry", () => {
  it("names every job type the way the database requires", () => {
    // Mirrors the CHECK constraint on jobs.type.
    for (const type of JOB_TYPES) expect(type).toMatch(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/);
  });

  it("keeps paid work out of the M1 queue", () => {
    expect(Object.values(JOB_DEFINITIONS).some((d) => d.paid)).toBe(false);
  });

  it("validates payloads", () => {
    const assetId = randomUUID();
    expect(parseJobPayload("asset.probe", { assetId })).toEqual({ assetId });
    expect(() => parseJobPayload("asset.probe", { assetId: "nope" })).toThrow();
  });

  it("derives idempotency keys and subjects from the work itself", () => {
    const assetId = randomUUID();
    expect(idempotencyKeys.assetProbe(assetId)).toBe(`asset.probe:${assetId}`);
    expect(jobSubject("asset.probe", { assetId })).toEqual({ kind: "asset", id: assetId });
    expect(jobSubject("asset.probe", { assetId: 42 })).toBeNull();
    expect(jobSubject("something.else", { assetId })).toBeNull();
  });

  it("labels unknown types by their raw name", () => {
    expect(isJobType("asset.probe")).toBe(true);
    expect(isJobType("render.final")).toBe(false);
    expect(jobLabel("asset.probe")).toBe("Analyse media");
    expect(jobLabel("render.final")).toBe("render.final");
  });
});

describe("isRetryable", () => {
  it("retries transient failures and fails permanent ones at once", () => {
    expect(isRetryable(new Error("socket hang up"))).toBe(true);
    expect(isRetryable(new ShutdownError())).toBe(true);
    expect(isRetryable(new NonRetryableError("unreadable file"))).toBe(false);
    for (const status of [408, 409, 429, 500, 503]) expect(isRetryable(ProviderError.fromStatus("p", status, "x")), String(status)).toBe(true);
    for (const status of [400, 401, 403, 404, 422]) expect(isRetryable(ProviderError.fromStatus("p", status, "x")), String(status)).toBe(false);
  });
});

describe("parseProbe", () => {
  const video = {
    streams: [
      { codec_type: "video", codec_name: "h264", width: 1080, height: 1920, avg_frame_rate: "30000/1001", disposition: { attached_pic: 0 } },
      { codec_type: "audio", codec_name: "aac", sample_rate: "48000", channels: 2 },
    ],
    format: { format_name: "mov,mp4,m4a,3gp,3g2,mj2", duration: "5.005000", bit_rate: "2500000" },
  };

  it("reads a video's dimensions, duration and codecs", () => {
    expect(parseProbe(video, "video")).toEqual({
      width: 1080,
      height: 1920,
      durationMs: 5005,
      media: {
        container: "mov,mp4,m4a,3gp,3g2,mj2",
        bitRate: 2_500_000,
        video: { codec: "h264", codedWidth: 1080, codedHeight: 1920, rotation: 0, fps: 29.97 },
        audio: { codec: "aac", sampleRate: 48_000, channels: 2 },
      },
    });
  });

  it("reports phone footage in its displayed orientation", () => {
    const rotated = structuredClone(video);
    Object.assign(rotated.streams[0], { width: 1920, height: 1080, side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }] });
    const info = parseProbe(rotated, "video");
    expect(info).toMatchObject({ width: 1080, height: 1920 });
    expect(info.media.video).toMatchObject({ codedWidth: 1920, codedHeight: 1080, rotation: 90 });
  });

  it("ignores the single-frame duration of still images", () => {
    const png = { streams: [{ codec_type: "video", codec_name: "png", width: 64, height: 48 }], format: { format_name: "png_pipe", duration: "0.040000" } };
    expect(parseProbe(png, "image")).toMatchObject({ width: 64, height: 48, durationMs: null });
  });

  it("ignores cover art in audio files", () => {
    const mp3 = {
      streams: [
        { codec_type: "audio", codec_name: "mp3", sample_rate: "44100", channels: 1 },
        { codec_type: "video", codec_name: "mjpeg", width: 600, height: 600, disposition: { attached_pic: 1 } },
      ],
      format: { duration: "182.4" },
    };
    expect(parseProbe(mp3, "audio")).toMatchObject({ width: null, height: null, durationMs: 182_400, media: { video: null } });
  });

  it("refuses files without a stream of the uploaded kind", () => {
    const audioOnly = { streams: [{ codec_type: "audio", codec_name: "aac" }], format: {} };
    expect(() => parseProbe(audioOnly, "video")).toThrow(NonRetryableError);
    expect(() => parseProbe({ streams: [] }, "audio")).toThrow(/No audio stream/);
    expect(() => parseProbe("garbage", "image")).toThrow(NonRetryableError);
  });

  it("normalises rotations and frame rates", () => {
    expect(rotationOf({ side_data_list: [{ rotation: 90 }] })).toBe(270);
    expect(rotationOf({ side_data_list: [{ rotation: -180 }] })).toBe(180);
    expect(rotationOf({ tags: { rotate: "90" } })).toBe(90);
    expect(rotationOf({})).toBe(0);
    expect(frameRate("25/1")).toBe(25);
    expect(frameRate("0/0")).toBeNull();
    expect(frameRate(undefined)).toBeNull();
  });
});

describe("summarizeMedia", () => {
  it("describes analysed media in a line per stream", () => {
    expect(
      summarizeMedia({ media: { video: { codec: "h264", fps: 29.97, rotation: 90 }, audio: { codec: "aac", sampleRate: 48000, channels: 2 } } }),
    ).toEqual({ video: "h264 · 29.97 fps · rotated 90°", audio: "aac · 48 kHz · stereo" });
    expect(summarizeMedia({ media: { video: null, audio: { codec: "pcm_s16le", sampleRate: 44100, channels: 1 } } })).toEqual({
      video: null,
      audio: "pcm_s16le · 44.1 kHz · mono",
    });
  });

  it("returns null when there is nothing to describe", () => {
    expect(summarizeMedia({})).toBeNull();
    expect(summarizeMedia(null)).toBeNull();
    expect(summarizeMedia({ media: "corrupt" })).toBeNull();
  });
});
