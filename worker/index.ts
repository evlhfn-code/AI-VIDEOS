import "./load-env";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { promisify } from "node:util";
import { parseServerEnv, type ServerEnv } from "@/config/env-schema";
import { createLogger } from "@/lib/logger";
import { assertProvidersAllowed } from "@/providers/registry";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { toError } from "./errors";
import { HANDLERS } from "./handlers";
import { Runner } from "./runner";
import type { WorkerConfig } from "./types";

/**
 * Background worker: `pnpm worker` (or `pnpm worker:dev` to restart on changes). Run one or more
 * alongside the web app; they coordinate through the jobs table, so any number can run at once.
 */

const SHUTDOWN_GRACE_MS = 25_000;
const execFileAsync = promisify(execFile);
const logger = createLogger("worker");

async function main(): Promise<void> {
  let env: ServerEnv;
  try {
    env = parseServerEnv();
    assertProvidersAllowed(env);
  } catch (error) {
    logger.fatal(toError(error).message);
    process.exit(1);
  }

  const ffprobePath = env.FFPROBE_PATH ?? "ffprobe";
  try {
    await execFileAsync(ffprobePath, ["-version"], { timeout: 10_000 });
  } catch {
    logger.fatal(
      { ffprobePath },
      "ffprobe is not available. Install FFmpeg (macOS: brew install ffmpeg; Debian/Ubuntu: sudo apt install ffmpeg) or set FFPROBE_PATH.",
    );
    process.exit(1);
  }

  const config: WorkerConfig = {
    workerId: `${hostname()}:${process.pid}:${randomBytes(3).toString("hex")}`,
    concurrency: env.WORKER_CONCURRENCY,
    leaseSeconds: 120,
    heartbeatMs: 30_000,
    pollMs: 2_000,
    staleSweepMs: 60_000,
    ffprobePath,
  };
  const admin = createSupabaseAdminClient({ url: env.NEXT_PUBLIC_SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY });
  const runner = new Runner({ admin, logger, config, handlers: HANDLERS });

  let stopping = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (stopping) {
      logger.warn({ signal }, "second signal received; exiting immediately");
      process.exit(1);
    }
    stopping = true;
    logger.info({ signal }, "shutting down");
    runner.stop(SHUTDOWN_GRACE_MS).then(
      () => {
        logger.info("worker stopped");
        process.exit(0);
      },
      (error: unknown) => {
        logger.error({ err: toError(error) }, "error while shutting down");
        process.exit(1);
      },
    );
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  logger.info(
    { workerId: config.workerId, concurrency: config.concurrency, jobTypes: Object.keys(HANDLERS), supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL },
    "worker started",
  );
  await runner.run();
}

main().catch((error: unknown) => {
  logger.fatal({ err: toError(error) }, "worker crashed");
  process.exit(1);
});
