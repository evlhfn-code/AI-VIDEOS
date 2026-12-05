import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import pino from "pino";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProviderError } from "@/providers/types";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import type { Database } from "@/shared/database.types";
import { HANDLERS } from "../../worker/handlers";
import { Runner } from "../../worker/runner";
import type { HandlerRegistry, JobHandler, WorkerConfig } from "../../worker/types";
import { createPool, createUser, deleteUsers, localApi } from "./helpers";

/**
 * The worker end to end: real Storage, real ffprobe, the real queue functions. Media fixtures are
 * generated with ffmpeg, so the suite is skipped where FFmpeg is not installed.
 *
 * Test jobs are enqueued at top priority and claimed in one batch, so jobs left in a development
 * database are never picked up. Stop any running `pnpm worker` first: it would claim them.
 */

type AssetRow = Database["public"]["Tables"]["assets"]["Row"];
type JobRow = Database["public"]["Tables"]["jobs"]["Row"];

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

const TOP_PRIORITY = 32_000;
const admin = createSupabaseAdminClient(
  (() => {
    const { url, secretKey } = localApi();
    return { url, secretKey };
  })(),
);
const silent = pino({ level: "silent" });

let pool: pg.Pool;
let owner: string;
let dir: string;
const uploaded: string[] = [];

function config(overrides: Partial<WorkerConfig> = {}): WorkerConfig {
  return {
    workerId: `test-${randomUUID().slice(0, 8)}`,
    concurrency: 4,
    leaseSeconds: 60,
    heartbeatMs: 60_000,
    pollMs: 100,
    staleSweepMs: 3_600_000,
    ffprobePath: process.env.FFPROBE_PATH || "ffprobe",
    ...overrides,
  };
}

function ffmpeg(...args: string[]) {
  execFileSync("ffmpeg", ["-y", "-v", "error", ...args], { cwd: dir, stdio: ["ignore", "ignore", "pipe"] });
}

/** Uploads a fixture (unless `upload` is false) and registers it as a pending asset. */
async function createAsset(
  kind: "image" | "video" | "audio",
  file: string,
  mimeType: string,
  { upload = true } = {},
): Promise<string> {
  const id = randomUUID();
  const path = `${owner}/unsorted/${kind}/${id}.${file.split(".").pop()}`;
  const body = readFileSync(join(dir, file));
  if (upload) {
    const { error } = await admin.storage.from("assets").upload(path, body, { contentType: mimeType });
    if (error) throw error;
    uploaded.push(path);
  }
  const { error } = await admin.from("assets").insert({
    id,
    owner_id: owner,
    kind,
    status: "pending",
    title: file,
    storage_path: path,
    mime_type: mimeType,
    size_bytes: body.length,
  });
  if (error) throw error;
  return id;
}

async function enqueue(assetId: string, maxAttempts = 3): Promise<JobRow> {
  const { data, error } = await admin.rpc("enqueue_job", {
    p_owner_id: owner,
    p_type: "asset.probe",
    p_payload: { assetId },
    p_idempotency_key: `test:${randomUUID()}`,
    p_priority: TOP_PRIORITY,
    p_max_attempts: maxAttempts,
  });
  if (error || !data) throw error ?? new Error("no job");
  return data;
}

/** Claims exactly `count` jobs (the top-priority test jobs) and waits for them to finish. */
async function runJobs(count: number, handlers: HandlerRegistry = HANDLERS, overrides: Partial<WorkerConfig> = {}) {
  const runner = new Runner({ admin, logger: silent, config: config({ concurrency: count, ...overrides }), handlers });
  const claimed = await runner.claimAndStart();
  await runner.waitForIdle();
  return claimed;
}

async function getAsset(id: string): Promise<AssetRow> {
  const { data, error } = await admin.from("assets").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

async function getJob(id: string): Promise<JobRow> {
  const { data, error } = await admin.from("jobs").select("*").eq("id", id).single();
  if (error) throw error;
  return data;
}

function sha256(file: string): string {
  return execFileSync("sha256sum", [join(dir, file)], { encoding: "utf8" }).split(" ")[0];
}

describe.skipIf(!hasFfmpeg)("worker: asset.probe", () => {
  beforeAll(async () => {
    pool = createPool();
    owner = await createUser(pool);
    dir = mkdtempSync(join(tmpdir(), "storyforge-worker-test-"));
    ffmpeg("-f", "lavfi", "-i", "color=c=0x3fb6d6:s=64x48", "-frames:v", "1", "image.png");
    ffmpeg(
      "-f", "lavfi", "-i", "testsrc=size=320x240:rate=25",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
      "-t", "1", "-c:v", "mpeg4", "-c:a", "aac", "-shortest", "video.mp4",
    );
    // Phone footage: stored landscape, displayed portrait via a rotation matrix.
    ffmpeg("-display_rotation", "90", "-i", "video.mp4", "-c", "copy", "rotated.mp4");
    ffmpeg("-f", "lavfi", "-i", "sine=frequency=440:sample_rate=44100:duration=1.5", "-ac", "2", "audio.wav");
    writeFileSync(join(dir, "not-a-video.mp4"), "this is plain text, not a video");
  });

  afterAll(async () => {
    if (uploaded.length > 0) await admin.storage.from("assets").remove(uploaded);
    await deleteUsers(pool, [owner]);
    await pool.end();
    rmSync(dir, { recursive: true, force: true });
  });

  it("analyses images, video, rotated video and audio", async () => {
    const image = await createAsset("image", "image.png", "image/png");
    const video = await createAsset("video", "video.mp4", "video/mp4");
    const rotated = await createAsset("video", "rotated.mp4", "video/mp4");
    const audio = await createAsset("audio", "audio.wav", "audio/wav");
    const jobs = await Promise.all([image, video, rotated, audio].map((id) => enqueue(id)));

    expect(await runJobs(4)).toBe(4);

    for (const job of jobs) {
      const done = await getJob(job.id);
      expect(done.status, done.last_error ?? "").toBe("completed");
      expect(done.progress).toBe(100);
    }

    const img = await getAsset(image);
    expect(img).toMatchObject({ status: "ready", width: 64, height: 48, duration_ms: null, checksum_sha256: sha256("image.png") });

    const vid = await getAsset(video);
    expect(vid).toMatchObject({ status: "ready", width: 320, height: 240, checksum_sha256: sha256("video.mp4") });
    expect(vid.duration_ms).toBeGreaterThanOrEqual(950);
    expect(vid.duration_ms).toBeLessThanOrEqual(1100);
    expect(vid.metadata).toMatchObject({ media: { video: { fps: 25, rotation: 0 }, audio: { sampleRate: 48000 } } });

    const rot = await getAsset(rotated);
    expect(rot).toMatchObject({ status: "ready", width: 240, height: 320 });
    expect(rot.metadata).toMatchObject({ media: { video: { codedWidth: 320, codedHeight: 240 } } });

    const aud = await getAsset(audio);
    expect(aud).toMatchObject({ status: "ready", width: null, height: null, duration_ms: 1500 });
    expect(aud.metadata).toMatchObject({ media: { audio: { sampleRate: 44100, channels: 2 }, video: null } });
  });

  it("fails at once on a file that is not readable media, and marks the asset failed", async () => {
    const id = await createAsset("video", "not-a-video.mp4", "video/mp4");
    const job = await enqueue(id);
    await runJobs(1);

    const failed = await getJob(job.id);
    expect(failed.status).toBe("failed");
    expect(failed.attempts).toBe(1);
    expect(failed.last_error).toMatch(/could not be read as media/i);
    expect((await getAsset(id)).status).toBe("failed");
  });

  it("fails when the file is missing from storage", async () => {
    const id = await createAsset("image", "image.png", "image/png", { upload: false });
    const job = await enqueue(id);
    await runJobs(1);

    const failed = await getJob(job.id);
    expect(failed.status).toBe("failed");
    expect(failed.last_error).toMatch(/missing from storage/i);
    expect((await getAsset(id)).status).toBe("failed");
  });

  it("completes without changes when the asset was deleted before the job ran", async () => {
    const job = await enqueue(randomUUID());
    await runJobs(1);

    const done = await getJob(job.id);
    expect(done.status).toBe("completed");
    expect(done.result).toEqual({ skipped: "asset_deleted" });
  });

  it("requeues a retryable failure with backoff and leaves the asset pending", async () => {
    const id = await createAsset("image", "image.png", "image/png");
    const job = await enqueue(id, 3);
    let cleanups = 0;
    const flaky: JobHandler<"asset.probe"> = {
      run: async () => {
        throw new Error("Storage timed out");
      },
      onFailed: async () => {
        cleanups += 1;
      },
    };
    await runJobs(1, { "asset.probe": flaky });

    const retried = await getJob(job.id);
    expect(retried.status).toBe("queued");
    expect(retried.attempts).toBe(1);
    expect(retried.last_error).toBe("Storage timed out");
    expect(new Date(retried.run_at).getTime()).toBeGreaterThan(Date.now());
    expect(cleanups).toBe(0);
    expect((await getAsset(id)).status).toBe("pending");
  });

  it("follows a provider error's retryable flag", async () => {
    const rejectedId = await createAsset("image", "image.png", "image/png");
    const limitedId = await createAsset("image", "image.png", "image/png");
    const rejected = await enqueue(rejectedId, 3);
    const limited = await enqueue(limitedId, 3);
    const provider: JobHandler<"asset.probe"> = {
      run: async ({ payload }) => {
        throw payload.assetId === rejectedId
          ? ProviderError.fromStatus("test-provider", 400, "Bad Request")
          : ProviderError.fromStatus("test-provider", 429, "Too Many Requests");
      },
    };
    await runJobs(2, { "asset.probe": provider });

    const failed = await getJob(rejected.id);
    expect(failed).toMatchObject({ status: "failed", attempts: 1 });
    expect(failed.last_error).toMatch(/400 Bad Request/);
    const retried = await getJob(limited.id);
    expect(retried).toMatchObject({ status: "queued", attempts: 1 });
    expect(retried.last_error).toMatch(/429 Too Many Requests/);
  });

  it("runs the failure cleanup once retries are used up", async () => {
    const id = await createAsset("image", "image.png", "image/png");
    const job = await enqueue(id, 1);
    let cleanups = 0;
    const broken: JobHandler<"asset.probe"> = {
      run: async () => {
        throw new Error("Storage timed out");
      },
      onFailed: (ctx, error) => {
        cleanups += 1;
        return HANDLERS["asset.probe"].onFailed!(ctx, error);
      },
    };
    await runJobs(1, { "asset.probe": broken });

    expect((await getJob(job.id)).status).toBe("failed");
    expect(cleanups).toBe(1);
    expect((await getAsset(id)).status).toBe("failed");
  });

  it("stops a job that is cancelled while it runs, and keeps it cancelled", async () => {
    const id = await createAsset("image", "image.png", "image/png");
    const job = await enqueue(id);
    let started!: () => void;
    const running = new Promise<void>((resolve) => (started = resolve));
    let sawAbort = false;
    const slow: JobHandler<"asset.probe"> = {
      run: ({ signal }) =>
        new Promise((_, reject) => {
          started();
          signal.addEventListener("abort", () => {
            sawAbort = true;
            reject(signal.reason);
          });
        }),
    };

    const runner = new Runner({ admin, logger: silent, config: config({ concurrency: 1, heartbeatMs: 50 }), handlers: { "asset.probe": slow } });
    expect(await runner.claimAndStart()).toBe(1);
    await running;
    const { error } = await admin.rpc("cancel_job", { p_job_id: job.id, p_owner_id: owner });
    expect(error).toBeNull();
    await runner.waitForIdle();

    expect(sawAbort).toBe(true);
    const cancelled = await getJob(job.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.last_error).toBeNull();
  });
});
