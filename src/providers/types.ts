import type { z } from "zod";

/**
 * Provider interfaces. Every external AI service is reached through one of these, so the rest of
 * the application never imports a vendor SDK. See docs/PROVIDERS.md.
 *
 * Each call returns `usage` describing what was consumed; callers pass it to `recordUsage()` so
 * every paid operation lands in the api_usage ledger.
 */

export type Capability = "llm" | "image" | "video" | "voice" | "audio";

/** Units consumed by one call, in the provider's own terms. */
export interface UsageReport {
  provider: string;
  model: string;
  operation: string;
  /** e.g. { input_tokens: 812, output_tokens: 1450 } or { characters: 640 } or { seconds: 5 }. */
  units: Record<string, number>;
  /** Provider credits, when the provider bills in credits. */
  credits?: number;
  /** Cost the provider itself reported for this call, in micro-USD. */
  reportedCostUsdMicros?: number;
  isMock: boolean;
}

export interface ProviderResult<T> {
  output: T;
  usage: UsageReport;
}

// ── Language models ─────────────────────────────────────────────────────────

export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LlmRequest {
  system?: string;
  messages: LlmMessage[];
  maxOutputTokens: number;
  temperature?: number;
}

export interface LanguageModelProvider {
  readonly id: string;
  readonly model: string;
  generateText(request: LlmRequest): Promise<ProviderResult<string>>;
  /** Generate JSON that validates against `schema`; adapters retry or throw on invalid output. */
  generateObject<T>(request: LlmRequest & { schema: z.ZodType<T>; schemaName: string }): Promise<ProviderResult<T>>;
}

// ── Images ──────────────────────────────────────────────────────────────────

export type AspectRatio = "9:16" | "16:9" | "1:1" | "4:5" | "3:4";

export interface ImageCapabilities {
  textToImage: boolean;
  /** Accepts reference images to keep characters consistent. */
  referenceImages: boolean;
  maxReferenceImages: number;
  aspectRatios: AspectRatio[];
  negativePrompt: boolean;
  seed: boolean;
}

export interface ReferenceImage {
  /** Signed URL or data the adapter can fetch. */
  url: string;
  role: "character" | "environment" | "style";
  /** Asset id, for traceability in generation metadata. */
  assetId?: string;
}

export interface ImageRequest {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: AspectRatio;
  references?: ReferenceImage[];
  seed?: number;
  count?: number;
}

export interface GeneratedMedia {
  bytes: Uint8Array;
  mimeType: string;
  width?: number;
  height?: number;
  durationMs?: number;
  /** Provider-side id, kept for support requests and dedupe. */
  providerAssetId?: string;
}

export interface ImageProvider {
  readonly id: string;
  readonly model: string;
  readonly capabilities: ImageCapabilities;
  generate(request: ImageRequest): Promise<ProviderResult<GeneratedMedia[]>>;
}

// ── Video (image-to-video) ──────────────────────────────────────────────────

export interface VideoCapabilities {
  imageToVideo: boolean;
  textToVideo: boolean;
  referenceImages: boolean;
  durationsSeconds: number[];
  aspectRatios: AspectRatio[];
  motionIntensity: boolean;
  /** Generation is asynchronous: submit, then poll. */
  async: boolean;
}

export interface VideoRequest {
  prompt: string;
  startImage?: ReferenceImage;
  references?: ReferenceImage[];
  durationSeconds: number;
  aspectRatio: AspectRatio;
  /** 0–1, only honoured when capabilities.motionIntensity. */
  motionIntensity?: number;
}

export type VideoTaskState =
  | { status: "pending" | "running"; progress?: number }
  | { status: "succeeded"; result: ProviderResult<GeneratedMedia> }
  | { status: "failed"; error: string; retryable: boolean };

export interface VideoProvider {
  readonly id: string;
  readonly model: string;
  readonly capabilities: VideoCapabilities;
  submit(request: VideoRequest): Promise<{ taskId: string }>;
  poll(taskId: string): Promise<VideoTaskState>;
}

// ── Voice ───────────────────────────────────────────────────────────────────

export interface VoiceCapabilities {
  wordTimestamps: boolean;
  emotionControl: boolean;
  speedControl: boolean;
  pronunciationDictionary: boolean;
}

export interface VoiceInfo {
  id: string;
  name: string;
  description?: string;
  previewUrl?: string;
}

export interface SpeechRequest {
  voiceId: string;
  text: string;
  speed?: number;
  stability?: number;
  style?: number;
}

export interface WordTiming {
  word: string;
  startMs: number;
  endMs: number;
}

export interface VoiceProvider {
  readonly id: string;
  readonly model: string;
  readonly capabilities: VoiceCapabilities;
  listVoices(): Promise<VoiceInfo[]>;
  synthesize(request: SpeechRequest): Promise<ProviderResult<GeneratedMedia & { words?: WordTiming[] }>>;
}

// ── Sound effects and music ─────────────────────────────────────────────────

export interface AudioCapabilities {
  soundEffects: boolean;
  music: boolean;
  maxDurationSeconds: number;
}

export interface AudioProvider {
  readonly id: string;
  readonly capabilities: AudioCapabilities;
  generateSoundEffect(request: { prompt: string; durationSeconds?: number }): Promise<ProviderResult<GeneratedMedia>>;
  generateMusic?(request: { prompt: string; durationSeconds: number }): Promise<ProviderResult<GeneratedMedia>>;
}

// ── Errors ──────────────────────────────────────────────────────────────────

/** Thrown by adapters. `retryable` drives the job queue's backoff decision. */
export class ProviderError extends Error {
  readonly provider: string;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(provider: string, message: string, opts: { retryable: boolean; status?: number; cause?: unknown }) {
    super(`[${provider}] ${message}`, { cause: opts.cause });
    this.name = "ProviderError";
    this.provider = provider;
    this.retryable = opts.retryable;
    this.status = opts.status;
  }

  /** HTTP status → retryable: rate limits, timeouts and 5xx are; other 4xx are not. */
  static fromStatus(provider: string, status: number, message: string): ProviderError {
    const retryable = status === 408 || status === 409 || status === 429 || status >= 500;
    return new ProviderError(provider, `${status} ${message}`, { retryable, status });
  }
}
