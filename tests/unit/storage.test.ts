import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isUuid } from "@/shared/ids";
import {
  buildAssetPath,
  inferMime,
  isAllowedMime,
  isProbeable,
  kindFromMime,
  normalizeMime,
  normalizeTags,
  parseAssetPath,
  safeExtension,
} from "@/shared/storage";

describe("asset paths", () => {
  const owner = randomUUID();
  const project = randomUUID();
  const asset = randomUUID();

  it("round-trips through build and parse", () => {
    for (const projectId of [project, null]) {
      const parts = { ownerId: owner, projectId, kind: "video" as const, assetId: asset, extension: "mp4" };
      expect(parseAssetPath(buildAssetPath(parts))).toEqual(parts);
    }
  });

  it("puts the owner id first, which the storage policies rely on", () => {
    expect(buildAssetPath({ ownerId: owner, projectId: null, kind: "image", assetId: asset, extension: "png" })).toBe(
      `${owner}/unsorted/image/${asset}.png`,
    );
  });

  it("rejects malformed or smuggled paths", () => {
    for (const bad of [
      `${owner}/unsorted/image/${asset}.png/../../x`,
      `../${owner}/unsorted/image/${asset}.png`,
      `${owner}/unsorted/script/${asset}.png`,
      `${owner}/elsewhere/image/${asset}.png`,
      `${owner}/unsorted/image/${asset}`,
      `${owner}/unsorted/image/${asset}.PNG`,
      `${owner.toUpperCase()}/unsorted/image/${asset}.png`,
      `/${owner}/unsorted/image/${asset}.png`,
      "",
    ]) {
      expect(parseAssetPath(bad), bad).toBeNull();
    }
  });
});

describe("MIME handling", () => {
  it("normalises parameters and case", () => {
    expect(normalizeMime("Text/Plain; charset=UTF-8")).toBe("text/plain");
  });

  it("falls back to the extension when the browser reports no type", () => {
    expect(inferMime("notes.md", "")).toBe("text/markdown");
    expect(inferMime("subs.SRT", "")).toBe("application/x-subrip");
    expect(inferMime("captions.vtt", "")).toBe("text/vtt");
    expect(inferMime("mystery", "")).toBe("application/octet-stream");
    expect(inferMime("clip.mp4", "video/mp4")).toBe("video/mp4");
  });

  it("accepts media and a short list of documents, and refuses SVG and executables", () => {
    for (const ok of ["image/png", "image/webp", "video/mp4", "video/quicktime", "audio/mpeg", "application/pdf", "text/plain"]) {
      expect(isAllowedMime(ok), ok).toBe(true);
    }
    for (const bad of ["image/svg+xml", "application/x-msdownload", "text/html", "application/octet-stream", ""]) {
      expect(isAllowedMime(bad), bad).toBe(false);
    }
  });

  it("derives the asset kind, and only media gets analysed", () => {
    expect(kindFromMime("image/jpeg")).toBe("image");
    expect(kindFromMime("video/webm")).toBe("video");
    expect(kindFromMime("audio/wav")).toBe("audio");
    expect(kindFromMime("application/pdf")).toBe("document");
    expect(kindFromMime("application/zip")).toBe("other");
    expect(["image", "video", "audio"].every((k) => isProbeable(k as never))).toBe(true);
    expect(isProbeable("document")).toBe(false);
  });

  it("keeps file extensions to a safe character set", () => {
    expect(safeExtension("Clip.MOV")).toBe("mov");
    expect(safeExtension("archive.tar.gz")).toBe("gz");
    expect(safeExtension("no-extension")).toBe("bin");
    expect(safeExtension("evil.p$p")).toBe("bin");
  });
});

describe("normalizeTags", () => {
  it("lower-cases, hyphenates and strips punctuation", () => {
    expect(normalizeTags("Night Rain, ROOFTOP,  hero!!, --edge--")).toEqual(["night-rain", "rooftop", "hero", "edge"]);
  });

  it("drops empties and duplicates", () => {
    expect(normalizeTags(" , hero, Hero ,, ")).toEqual(["hero"]);
  });

  it("caps tag length at 40 and the count at 20", () => {
    expect(normalizeTags("a".repeat(60))[0]).toHaveLength(40);
    expect(normalizeTags(Array.from({ length: 30 }, (_, i) => `t${i}`).join(","))).toHaveLength(20);
  });
});

describe("isUuid", () => {
  it("accepts canonical UUIDs only", () => {
    expect(isUuid(randomUUID())).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(isUuid(`${randomUUID()} `)).toBe(false);
    expect(isUuid(42)).toBe(false);
  });
});
