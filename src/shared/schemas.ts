import { z } from "zod";
import { GENRES, TARGET_DURATIONS, UPLOAD_ROLES, type Genre } from "./domain";
import { isAllowedMime, MAX_UPLOAD_BYTES } from "./storage";
import { MICROS_PER_USD, parseUsdToMicros } from "./format";

/** Input schemas shared by forms (client) and Server Actions (server). */

/** Upper bound for a budget field. Larger values are almost certainly typos. */
export const MAX_BUDGET_USD = 1_000_000;

const genreValues = GENRES.map((g) => g.value) as [Genre, ...Genre[]];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

// FormData.get() returns null for a missing field, so accept null/undefined as "no budget".
const budget = z
  .string()
  .nullish()
  .transform((value, ctx) => {
    if (!value) return null;
    let micros: number | null;
    try {
      micros = parseUsdToMicros(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "Enter a dollar amount like 25 or 12.50" });
      return z.NEVER;
    }
    if (micros !== null && micros > MAX_BUDGET_USD * MICROS_PER_USD) {
      ctx.addIssue({ code: "custom", message: "Budgets are capped at $1,000,000" });
      return z.NEVER;
    }
    return micros;
  });

const duration = z.coerce
  .number()
  .refine((n): n is (typeof TARGET_DURATIONS)[number] => (TARGET_DURATIONS as readonly number[]).includes(n), {
    message: "Pick 30, 45, 60 or 90 seconds",
  });

export const createProjectSchema = z.object({
  title: z.string().trim().min(1, "Give the project a title").max(120),
  concept: z.string().trim().min(1, "Describe the concept in a sentence").max(2000),
  genre: z.enum(genreValues),
  targetDurationS: duration,
  tone: optionalText(120),
  budget,
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = createProjectSchema.extend({
  logline: optionalText(300),
});
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;

export const createEpisodeSchema = z.object({
  projectId: z.uuid(),
  title: z.string().trim().min(1, "Give the episode a title").max(160),
  synopsis: optionalText(2000),
  targetDurationS: duration,
});
export type CreateEpisodeInput = z.infer<typeof createEpisodeSchema>;

export const uploadIntentSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().refine(isAllowedMime, "This file type is not supported"),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(MAX_UPLOAD_BYTES, "Files are limited to 500 MiB"),
  projectId: z.uuid().nullable(),
  role: z.enum(UPLOAD_ROLES),
});
export type UploadIntentInput = z.infer<typeof uploadIntentSchema>;

export const finalizeUploadSchema = z.object({
  assetId: z.uuid(),
  path: z.string().min(1).max(512),
  title: z.string().trim().min(1).max(200),
  mimeType: z.string().refine(isAllowedMime),
  projectId: z.uuid().nullable(),
  role: z.enum(UPLOAD_ROLES),
});
export type FinalizeUploadInput = z.infer<typeof finalizeUploadSchema>;

export const updateAssetSchema = z.object({
  assetId: z.uuid(),
  title: z.string().trim().min(1).max(200),
  tags: z.string().max(500),
  projectId: z
    .string()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.uuid().nullable()),
});

// ── Auth and profile ──────────────────────────────────────────────────────────

const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address"));

export const signInSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password").max(72),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  displayName: optionalText(80),
  email,
  // Supabase Auth hashes with bcrypt, which only uses the first 72 bytes.
  password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

export const updateProfileSchema = z.object({
  displayName: optionalText(80),
  defaultBudget: budget,
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ── Form state ────────────────────────────────────────────────────────────────

/**
 * Shape returned by form Server Actions and consumed by `useActionState`. `values` echoes the
 * submitted text back so a form keeps the user's input after a failed submit (React resets
 * uncontrolled fields when an action finishes; they reset to these values). Never echo secrets.
 */
export type FormState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  values?: Record<string, string>;
};

export const initialFormState: FormState = { ok: false };

/** Collect the named text fields of a submission, for echoing back in `FormState.values`. */
export function formValues(formData: FormData, keys: readonly string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const key of keys) {
    const value = formData.get(key);
    if (typeof value === "string") values[key] = value;
  }
  return values;
}

export function formErrorState(error: z.ZodError, values?: Record<string, string>): FormState {
  return {
    ok: false,
    message: "Check the highlighted fields.",
    fieldErrors: z.flattenError(error).fieldErrors as Record<string, string[] | undefined>,
    values,
  };
}
