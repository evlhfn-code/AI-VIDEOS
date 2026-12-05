import type { HandlerRegistry } from "../types";
import { assetProbe } from "./asset-probe";

/** One handler per job type; adding a job type without a handler is a type error. */
export const HANDLERS: HandlerRegistry = {
  "asset.probe": assetProbe,
};
