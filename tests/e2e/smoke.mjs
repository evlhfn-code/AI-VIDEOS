// End-to-end smoke test: a new user signs up, creates a project and an episode, uploads media,
// and the worker analyses it. Runs against a live stack:
//
//   pnpm db:start            # local Supabase
//   pnpm build && pnpm start # or pnpm dev
//   pnpm worker              # in another terminal
//   pnpm test:e2e
//
// Env: BASE_URL (default http://localhost:3000); SMOKE_SCREENSHOTS=<dir> saves a screenshot per
// step. First run on a new machine: pnpm exec playwright install chromium.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";

const BASE = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const SHOTS = process.env.SMOKE_SCREENSHOTS;
const ANALYSIS_TIMEOUT_MS = 60_000;

const problems = [];
const steps = [];
const media = mkdtempSync(join(tmpdir(), "storyforge-smoke-"));

function makeMedia() {
  const files = [];
  try {
    const ff = (...args) => execFileSync("ffmpeg", ["-y", "-v", "error", ...args], { cwd: media, stdio: "ignore" });
    ff("-f", "lavfi", "-i", "testsrc=size=1080x1920:rate=24", "-t", "1", "-c:v", "mpeg4", "-pix_fmt", "yuv420p", "clip.mp4");
    ff("-f", "lavfi", "-i", "color=c=0xf58a45:s=1080x1920", "-frames:v", "1", "frame.png");
    files.push({ name: "clip.mp4", width: 1080, height: 1920 }, { name: "frame.png", width: 1080, height: 1920 });
  } catch {
    // No FFmpeg: a 1×1 PNG still exercises upload and analysis.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    );
    writeFileSync(join(media, "frame.png"), png);
    files.push({ name: "frame.png", width: 1, height: 1 });
  }
  return files;
}

async function step(name, fn) {
  const started = Date.now();
  try {
    await fn();
    steps.push(`  ✓ ${name} (${Date.now() - started} ms)`);
  } catch (error) {
    steps.push(`  ✗ ${name}: ${error.message.split("\n")[0]}`);
    throw error;
  }
}

/**
 * The visible studio content. Next keeps recently visited routes mounted but hidden (so back
 * navigation restores their state), so queries must skip hidden copies.
 */
const studio = (page) => page.locator("#main");
const visible = (locator) => locator.filter({ visible: true });

/**
 * Waits until the streamed parts of the page have arrived. Pages prerender a shell and stream
 * their data in behind loading skeletons, which carry aria-busy="true" until replaced.
 */
async function streamed(page) {
  await page.waitForFunction(
    () => ![...document.querySelectorAll('#main [aria-busy="true"]')].some((el) => el.checkVisibility()),
    null,
    { timeout: 15_000 },
  );
}

/** Waits for the page heading, its streamed data and its entrance animation, then checks it is not blank. */
async function settle(page, label) {
  await visible(studio(page).locator("h1")).first().waitFor({ timeout: 15_000 });
  await streamed(page);
  // Wait out finite animations (the page entrance); looping ones (status pulses) never finish.
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every((a) => a.playState !== "running" || a.effect?.getComputedTiming().endTime === Infinity),
    null,
    { timeout: 5_000 },
  );
  const textLength = await studio(page).innerText().then((t) => t.trim().length);
  if (textLength < 40) problems.push(`${label}: main content looks blank (${textLength} characters)`);
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${label}.png`), fullPage: true });
}

/** Waits until React has hydrated an element (it attaches __reactProps$ keys to DOM nodes). */
async function hydrated(page, selector) {
  await page.waitForFunction(
    (sel) => {
      const el = document.querySelector(sel);
      return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps$"));
    },
    selector,
    { timeout: 15_000 },
  );
}

async function main() {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const files = makeMedia();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on("pageerror", (e) => problems.push(`page error on ${page.url()}: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console error on ${page.url()}: ${m.text()}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 500) problems.push(`HTTP ${r.status()} for ${r.request().method()} ${r.url()}`);
  });

  const email = `smoke-${Date.now()}@storyforge.test`;
  let projectUrl;

  try {
    await step("sign up", async () => {
      await page.goto(`${BASE}/signup`);
      await hydrated(page, "form");
      await page.fill("#displayName", "Smoke Test");
      await page.fill("#email", email);
      await page.fill("#password", "smoke-test-password-42");
      await page.click("button[type=submit]");
      await page.waitForURL(`${BASE}/`, { timeout: 15_000 }).catch(async () => {
        const text = await visible(page.locator("main")).first().innerText();
        throw new Error(
          /inbox/i.test(text)
            ? "Sign-up asks for email confirmation; disable it for local runs (supabase/config.toml)."
            : `Sign-up did not reach the dashboard: ${text.slice(0, 200)}`,
        );
      });
      await visible(studio(page).getByText("Your studio is ready")).waitFor({ timeout: 15_000 });
      await settle(page, "01-dashboard-empty");
    });

    await step("create a project", async () => {
      await page.goto(`${BASE}/projects/new`);
      await hydrated(page, "form");
      await page.fill("#title", "Smoke Signal");
      await page.fill("#concept", "A lighthouse keeper's signal starts answering back.");
      await page.click("text=45s");
      await page.fill("#budget", "12.50");
      await page.click("button:has-text('Create project')");
      await page.waitForURL(/\/projects\/[0-9a-f-]{36}$/, { timeout: 15_000 });
      projectUrl = page.url();
      await settle(page, "02-project");
    });

    await step("create an episode with all 17 pipeline stages", async () => {
      await hydrated(page, "#episode-title");
      await page.fill("#episode-title", "Pilot");
      await page.click("button:has-text('Create episode')");
      await page.waitForURL(/\/episodes\/[0-9a-f-]{36}$/, { timeout: 15_000 });
      await settle(page, "03-episode");
      const stages = await visible(studio(page).getByText(/^\d{2}$/)).count();
      if (stages !== 17) throw new Error(`expected 17 stages, found ${stages}`);
    });

    await step(`upload ${files.length} file(s)`, async () => {
      await page.goto(`${BASE}/assets?project=${projectUrl.split("/").pop()}`);
      await hydrated(page, "input[type=file]");
      await page.setInputFiles("input[type=file]", files.map((f) => join(media, f.name)));
      await page.waitForFunction(
        (n) => [...document.querySelectorAll("#upload p")].filter((p) => /· Uploaded/.test(p.textContent ?? "")).length >= n,
        files.length,
        { timeout: 60_000 },
      );
    });

    await step("worker analyses the uploads; the library updates without a reload", async () => {
      await page.goto(`${BASE}/assets?project=${projectUrl.split("/").pop()}`);
      await streamed(page);
      // The page refreshes itself while analysis runs, so wait on the live DOM.
      const finished = await page
        .waitForFunction(
          () => {
            const main = [...document.querySelectorAll("#main")].find((el) => el.checkVisibility());
            const text = main?.textContent ?? "";
            return text.includes("Analysis failed") || !text.includes("Analysing");
          },
          null,
          { timeout: ANALYSIS_TIMEOUT_MS, polling: 500 },
        )
        .then(() => true, () => false);
      if (!finished) throw new Error("analysis did not finish. Is `pnpm worker` running?");
      if ((await visible(studio(page).getByText("Analysis failed")).count()) > 0) {
        throw new Error("an upload failed analysis; see the Jobs page");
      }
      await settle(page, "04-assets");
    });

    await step("asset page shows the analysed dimensions", async () => {
      const first = files[0];
      await visible(studio(page).locator("a[href^='/assets/']", { hasText: first.name.replace(/\.[^.]+$/, "") })).first().click();
      await page.waitForURL(/\/assets\/[0-9a-f-]{36}$/);
      await settle(page, "05-asset");
      await visible(studio(page).getByText(`${first.width} × ${first.height}`)).waitFor({ timeout: 5_000 });
      await visible(studio(page).getByText(/^[0-9a-f]{64}$/)).waitFor({ timeout: 5_000 });
    });

    await step("jobs page lists the completed analyses", async () => {
      await page.goto(`${BASE}/jobs?status=completed`);
      await settle(page, "06-jobs");
      const completed = await visible(studio(page).getByText("Analyse media", { exact: false })).count();
      if (completed < files.length) throw new Error(`expected ${files.length} completed jobs, found ${completed}`);
    });

    await step("every studio page renders", async () => {
      for (const [path, label] of [["/", "07-dashboard"], ["/projects", "08-projects"], ["/settings", "09-settings"], [`${new URL(projectUrl).pathname}/edit`, "10-project-edit"]]) {
        await page.goto(`${BASE}${path}`);
        await settle(page, label);
      }
    });

    await step("sign out", async () => {
      await hydrated(page, "button[popovertarget='account-menu']");
      await page.click("button[popovertarget='account-menu']");
      await page.click("#account-menu button:has-text('Sign out')");
      await page.waitForURL(/\/login/, { timeout: 15_000 });
      await page.goto(`${BASE}/`);
      await page.waitForURL(/\/login/, { timeout: 15_000 });
    });
  } catch {
    // Reported below.
  } finally {
    await browser.close();
    rmSync(media, { recursive: true, force: true });
  }

  const failedStep = steps.some((s) => s.startsWith("  ✗"));
  console.log(`StoryForge smoke test against ${BASE}\n${steps.join("\n")}`);
  if (problems.length) console.log(`\nProblems:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  if (failedStep || problems.length) process.exit(1);
  console.log("\nAll steps passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
