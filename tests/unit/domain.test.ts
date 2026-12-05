import { describe, expect, it } from "vitest";
import { Constants } from "@/shared/database.types";
import {
  ASSET_KINDS,
  ASSET_ROLE_LABELS,
  ASSET_STATUS_LABELS,
  EPISODE_STATUS_LABELS,
  GENRES,
  JOB_STATUS_LABELS,
  STAGES,
  STAGE_BY_KEY,
  STAGE_STATUS_LABELS,
  UPLOAD_ROLES,
  stageProgress,
} from "@/shared/domain";

/** The app's vocabulary must match the Postgres enums exactly (generated into database.types.ts). */
const db = Constants.public.Enums;

describe("domain ↔ database enums", () => {
  it("lists every genre, in database order", () => {
    expect(GENRES.map((g) => g.value)).toEqual(db.genre);
  });

  it("lists every pipeline stage, in database (pipeline) order", () => {
    expect(STAGES.map((s) => s.key)).toEqual(db.pipeline_stage_key);
  });

  it("labels every status and role the database can hold", () => {
    expect(Object.keys(STAGE_STATUS_LABELS).sort()).toEqual([...db.stage_status].sort());
    expect(Object.keys(JOB_STATUS_LABELS).sort()).toEqual([...db.job_status].sort());
    expect(Object.keys(EPISODE_STATUS_LABELS).sort()).toEqual([...db.episode_status].sort());
    expect(Object.keys(ASSET_STATUS_LABELS).sort()).toEqual([...db.asset_status].sort());
    expect(Object.keys(ASSET_ROLE_LABELS).sort()).toEqual([...db.asset_role].sort());
    expect(ASSET_KINDS.map((k) => k.value)).toEqual(db.asset_kind);
  });
});

describe("pipeline stage catalogue", () => {
  it("has 17 stages, each with an index entry", () => {
    expect(STAGES).toHaveLength(17);
    for (const stage of STAGES) expect(STAGE_BY_KEY[stage.key]).toBe(stage);
  });

  it("never marks an approval gate as paid: gates only review output", () => {
    for (const stage of STAGES.filter((s) => s.approvalGate)) expect(stage.paid, stage.key).toBe(false);
  });

  it("puts an approval gate after every paid story and design step", () => {
    const gateAfter = (key: string) => {
      const index = STAGES.findIndex((s) => s.key === key);
      return STAGES.slice(index + 1).find((s) => s.approvalGate || s.paid);
    };
    expect(gateAfter("script_generation")?.key).toBe("script_approval");
    expect(gateAfter("character_generation")?.key).toBe("character_approval");
    expect(gateAfter("storyboarding")?.key).toBe("storyboard_approval");
    expect(gateAfter("image_generation")?.key).toBe("image_approval");
  });

  it("assigns each stage to a roadmap milestone after the foundation", () => {
    for (const stage of STAGES) {
      expect(stage.milestone, stage.key).toBeGreaterThanOrEqual(2);
      expect(stage.milestone, stage.key).toBeLessThanOrEqual(6);
    }
  });

  it("only lets users upload with roles that are not produced by the pipeline", () => {
    expect(UPLOAD_ROLES).not.toContain("final_render");
    expect(UPLOAD_ROLES).not.toContain("scene_clip");
    expect(UPLOAD_ROLES).toContain("character_reference");
  });
});

describe("stageProgress", () => {
  it("is a clamped fraction", () => {
    expect(stageProgress(0, 17)).toBe(0);
    expect(stageProgress(17, 17)).toBe(1);
    expect(stageProgress(5, 0)).toBe(0);
    expect(stageProgress(20, 17)).toBe(1);
  });
});
