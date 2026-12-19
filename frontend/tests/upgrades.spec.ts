import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const shotsDir = path.resolve("../submission/screenshots");

test("navigation, District Intelligence, Road DNA, and Time Machine workspaces", async ({
  page,
}) => {
  test.setTimeout(90_000);
  fs.mkdirSync(shotsDir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  // 1. Mission Control + In-Scene HUD Pills + Theme + Command Palette + Screenshot
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mission Control" })).toBeVisible();
  await expect(page.getByText("Engine online")).toBeVisible();
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(page.getByRole("group", { name: "Quick camera presets" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Quick weather conditions" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Corridor quick selector" })).toBeVisible();
  const roadpatchToggle = page.getByRole("button", { name: "With RoadPatch" });
  await expect(roadpatchToggle).toBeEnabled({ timeout: 10_000 });
  await roadpatchToggle.click();
  await expect(roadpatchToggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Baseline (As-Is)" }).click();
  await page.getByRole("button", { name: /SH-78 Valparai/ }).click();
  await expect(page.getByLabel("Road corridor")).toHaveValue("valparai-sh78-real");
  await page.getByRole("button", { name: /Valparai Hairpin 07/ }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shotsDir, "01-mission-control.png") });

  // Light theme toggle & restore dark theme
  await page.getByRole("button", { name: /Switch to light theme/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: /Switch to dark theme/ }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // Command palette -> District Intelligence
  await page.getByRole("button", { name: "Open command palette" }).click();
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.getByPlaceholder(/Jump to workspace/).fill("District");
  await page.getByRole("button", { name: /Go to District Intelligence/ }).click();
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "District Intelligence" })).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText(/Priority #/)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: path.join(shotsDir, "02-district-intelligence.png") });

  // 2. Road DNA Radar + Sight/Stopping Profile + IRC Audit + Focus 3D Twin
  await page.goto("/#road-compiler");
  await expect(page.getByText("Road DNA — Structural Safety Fingerprint")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("IRC Speed-Envelope & Weather Friction Audit")).toBeVisible({
    timeout: 15_000,
  });
  await page.screenshot({ path: path.join(shotsDir, "03-road-dna-compiler.png") });
  await page.getByRole("button", { name: /Focus 3D Twin/ }).click();
  await expect(page.getByRole("heading", { name: "Mission Control" })).toBeVisible();
  await expect(page.getByText("DIAGNOSTIC FOCUS")).toBeVisible();

  // 3. Accident Time Machine (Counterfactual Arena) + Live HUD
  await page.goto("/#counterfactual-arena");
  await expect(page.getByText("Synchronized Speed, Stopping & Separation Traces")).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText("Min Pair Separation (Base → Treated)")).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shotsDir, "04-accident-time-machine.png") });

  expect(errors).toEqual([]);
});

test("AutoDesign, Validation Workbench, Copilot, PDF Report, and Judge Mode", async ({
  page,
}) => {
  test.setTimeout(90_000);
  fs.mkdirSync(shotsDir, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));

  // 4. RoadPatch AutoDesign Studio (AutoDesign from Road DNA + undo/redo)
  await page.goto("/#intervention-studio");
  await expect(page.getByText("Baseline vs Design Impact")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: /AutoDesign from Road DNA/ }).click();
  await expect(page.getByText(/R0\d{2} →/).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole("checkbox", { name: /Include Rumble strips/ }).check();
  await page.getByRole("button", { name: "Undo intervention edit" }).click();
  await expect(page.getByRole("checkbox", { name: /Include Rumble strips/ })).not.toBeChecked();

  // 5. Validation Workbench
  await page.goto("/#validation-workbench");
  await page.getByLabel(/Anonymised speed observations/).fill("42, 46, 49, 44, 51");
  await page.getByLabel(/Measured sight/).fill("28");
  await page.getByRole("button", { name: "Compare model vs observations" }).click();
  await expect(page.getByText("Observed Mean")).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: path.join(shotsDir, "05-validation-workbench.png") });

  // 6. Road Safety Copilot
  await page.goto("/#safety-copilot");
  await page.getByRole("button", { name: /Why did serious conflicts increase/ }).click();
  await expect(page.getByText(/deterministic_offline/)).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: path.join(shotsDir, "06-safety-copilot.png") });

  // 7. Engineering Reports PDF export
  await page.goto("/#engineering-reports");
  const pdfDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download PDF" }).click();
  expect((await pdfDownload).suggestedFilename()).toMatch(/\.pdf$/);

  // 8. Judge Mode 2-minute demo
  await page.getByRole("button", { name: "Judge Mode" }).click();
  await expect(page.getByRole("dialog", { name: /Judge Mode/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Seed 17 Replay/)).toBeVisible();
  await page.screenshot({ path: path.join(shotsDir, "07-judge-mode.png") });
  await page.getByRole("button", { name: "Exit Judge Mode" }).click();

  expect(errors).toEqual([]);
});

test("mobile layout renders cleanly without horizontal overflow", async ({
  page,
}) => {
  test.setTimeout(60_000);
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mission Control" })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shotsDir, "08-mobile-mission-control.png") });

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(overflow).toBe(false);

  // Mobile nav drawer opens and navigates cleanly
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "District Intelligence" }).click();
  await expect(page.getByRole("heading", { name: "District Intelligence" })).toBeVisible({
    timeout: 15_000,
  });
});
