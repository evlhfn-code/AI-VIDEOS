import "server-only";
import type { FormState } from "@/shared/schemas";
import { logger } from "./logger";

/**
 * Turn an unexpected failure inside a Server Action into form state. The message is shown to the
 * signed-in user about their own data; the full error goes to the server log.
 */
export function actionFailure(error: unknown, fallback: string, values?: Record<string, string>): FormState {
  logger.error({ err: error }, fallback);
  return { ok: false, message: error instanceof Error && error.message ? error.message : fallback, values };
}

export const invalidRequest: FormState = { ok: false, message: "That request was not valid. Reload and try again." };
