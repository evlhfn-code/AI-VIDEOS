import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  createEpisodeSchema,
  createProjectSchema,
  formErrorState,
  formValues,
  signInSchema,
  signUpSchema,
  updateAssetSchema,
  updateProfileSchema,
  uploadIntentSchema,
} from "@/shared/schemas";
import { safeRedirectPath } from "@/shared/redirect";

const project = {
  title: "  The Last Lantern ",
  concept: "A lamplighter learns the lights keep something out.",
  genre: "dark_fantasy",
  targetDurationS: "45",
  tone: "",
  budget: "25",
};

describe("createProjectSchema", () => {
  it("trims text, coerces the duration and converts the budget to micro-USD", () => {
    expect(createProjectSchema.parse(project)).toEqual({
      title: "The Last Lantern",
      concept: project.concept,
      genre: "dark_fantasy",
      targetDurationS: 45,
      tone: null,
      budget: 25_000_000,
    });
  });

  it("treats a missing or blank budget as no budget", () => {
    expect(createProjectSchema.parse({ ...project, budget: null }).budget).toBeNull();
    expect(createProjectSchema.parse({ ...project, budget: "" }).budget).toBeNull();
  });

  it("explains invalid budgets, durations and genres", () => {
    const result = createProjectSchema.safeParse({ ...project, budget: "abc", targetDurationS: "50", genre: "musical" });
    expect(result.success).toBe(false);
    const errors = formErrorState(result.error!).fieldErrors!;
    expect(errors.budget).toEqual(["Enter a dollar amount like 25 or 12.50"]);
    expect(errors.targetDurationS).toEqual(["Pick 30, 45, 60 or 90 seconds"]);
    expect(errors.genre).toBeDefined();
  });

  it("caps budgets at $1,000,000", () => {
    expect(createProjectSchema.safeParse({ ...project, budget: "1000000" }).success).toBe(true);
    const over = createProjectSchema.safeParse({ ...project, budget: "1000000.01" });
    expect(over.error?.issues[0].message).toBe("Budgets are capped at $1,000,000");
  });

  it("requires a title and a concept", () => {
    const result = createProjectSchema.safeParse({ ...project, title: "   ", concept: "" });
    expect(Object.keys(formErrorState(result.error!).fieldErrors!)).toEqual(expect.arrayContaining(["title", "concept"]));
  });
});

describe("other input schemas", () => {
  it("validates episode input", () => {
    expect(createEpisodeSchema.safeParse({ projectId: randomUUID(), title: "Pilot", synopsis: "", targetDurationS: "60" }).success).toBe(true);
    expect(createEpisodeSchema.safeParse({ projectId: "nope", title: "Pilot", targetDurationS: "60" }).success).toBe(false);
  });

  it("refuses unsupported or oversized uploads before they start", () => {
    const base = { filename: "clip.mp4", mimeType: "video/mp4", sizeBytes: 1024, projectId: null, role: "upload" };
    expect(uploadIntentSchema.safeParse(base).success).toBe(true);
    expect(uploadIntentSchema.safeParse({ ...base, mimeType: "image/svg+xml" }).success).toBe(false);
    expect(uploadIntentSchema.safeParse({ ...base, sizeBytes: 500 * 1024 * 1024 + 1 }).success).toBe(false);
    expect(uploadIntentSchema.safeParse({ ...base, role: "final_render" }).success).toBe(false);
  });

  it("reads an empty project choice as unsorted", () => {
    expect(updateAssetSchema.parse({ assetId: randomUUID(), title: "Hero", tags: "", projectId: "" }).projectId).toBeNull();
  });

  it("normalises sign-in email and enforces bcrypt's password limits on sign-up", () => {
    expect(signInSchema.parse({ email: "  Mara@Example.COM ", password: "x" }).email).toBe("mara@example.com");
    expect(signUpSchema.safeParse({ email: "a@b.co", password: "short" }).success).toBe(false);
    expect(signUpSchema.safeParse({ email: "a@b.co", password: "x".repeat(73) }).success).toBe(false);
    expect(signUpSchema.parse({ email: "a@b.co", password: "long-enough" }).displayName).toBeNull();
  });

  it("validates the profile budget like the project budget", () => {
    expect(updateProfileSchema.parse({ displayName: "Mara", defaultBudget: "12.5" }).defaultBudget).toBe(12_500_000);
  });
});

describe("form state helpers", () => {
  it("echoes only the requested text fields", () => {
    const data = new FormData();
    data.set("title", "Kept");
    data.set("password", "never echoed");
    data.set("file", new Blob(["x"]));
    expect(formValues(data, ["title", "file", "missing"])).toEqual({ title: "Kept" });
  });
});

describe("safeRedirectPath", () => {
  it("allows same-origin paths with query and hash", () => {
    expect(safeRedirectPath("/projects/abc?tab=assets#upload")).toBe("/projects/abc?tab=assets#upload");
    expect(safeRedirectPath("/")).toBe("/");
  });

  it("refuses anything that could leave the site", () => {
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "/\t/evil.example",
      "javascript:alert(1)",
      "projects",
      "",
      null,
      42,
      `/${"a".repeat(3000)}`,
    ]) {
      expect(safeRedirectPath(bad), String(bad)).toBe("/");
    }
  });

  it("uses the given fallback", () => {
    expect(safeRedirectPath("//evil.example", "/projects")).toBe("/projects");
  });
});
