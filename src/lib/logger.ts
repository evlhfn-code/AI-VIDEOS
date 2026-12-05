import pino, { type Logger } from "pino";

/**
 * pino logger factory shared by the web process and the worker. Logs are JSON lines with a
 * `service` field; secrets must never be logged (pass ids, not tokens or keys). Common secret
 * field names are redacted as a safety net.
 *
 * Writes are synchronous: log volume is low, and the worker logs right before `process.exit` (fatal
 * start-up errors, shutdown), where pino's default asynchronous writes can reorder or drop lines.
 */
export function createLogger(service: string, level: string = process.env.LOG_LEVEL || "info"): Logger {
  return pino(
    {
      level,
      base: { service },
      redact: {
        paths: ["*.apiKey", "*.api_key", "*.token", "*.password", "*.secret", "*.authorization", "headers.authorization"],
        censor: "[redacted]",
      },
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    pino.destination({ dest: 1, sync: true }),
  );
}
