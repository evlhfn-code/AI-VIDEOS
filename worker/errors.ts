import { ProviderError } from "@/providers/types";

/**
 * A failure that retrying cannot fix: an unreadable file, an invalid payload, a record that no
 * longer fits the job. The job fails immediately instead of using up its retries.
 */
export class NonRetryableError extends Error {
  override name = "NonRetryableError";
}

/** The worker is shutting down and stopped this job before it finished. Retryable. */
export class ShutdownError extends Error {
  override name = "ShutdownError";
  constructor() {
    super("The worker shut down before the job finished.");
  }
}

/**
 * Whether a failed attempt is worth another try. Permanent failures (NonRetryableError, or a
 * provider error such as a rejected request) fail the job at once instead of using up its retries.
 */
export function isRetryable(error: Error): boolean {
  if (error instanceof NonRetryableError) return false;
  if (error instanceof ProviderError) return error.retryable;
  return true;
}

export function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (value && typeof value === "object" && "message" in value && typeof value.message === "string") {
    return new Error(value.message);
  }
  return new Error(String(value));
}
