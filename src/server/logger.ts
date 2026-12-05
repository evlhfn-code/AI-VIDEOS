import "server-only";
import { createLogger } from "@/lib/logger";

/** Structured JSON logger for the web process. The worker creates its own with the same factory. */
export const logger = createLogger("web");
