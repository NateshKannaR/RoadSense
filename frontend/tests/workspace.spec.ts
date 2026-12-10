import { expect, test } from "@playwright/test";

test("mission control renders the actual twin and synchronised replay", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Mission Control" }),
  ).toBeVisible();
  await expect(page.getByText("Engine online")).toBeVisible();
  await expect(page.locator(".scene canvas")).toBeVisible();
  await expect(page.getByText("Active vehicles")).toBeVisible();
  await expect(page.getByText("FOCUS SEGMENT", { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole("button", { name: "Survey flyover" }).click();
  await expect(page.getByLabel("Camera mode")).toHaveValue("Survey flyover");
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await page
    .getByRole("button", { name: "Open overhead survey camera" })
    .click();
  await expect(page.getByLabel("Camera mode")).toHaveValue("Bird’s-eye");

  await expect(
    page.getByRole("button", { name: /Simulated contact/ }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Visual layers" }).click();
  await page.getByRole("checkbox", { name: "Vehicle trajectories" }).check();
  await page.getByRole("checkbox", { name: "Terrain contours" }).check();
  await page.getByRole("button", { name: "2D view" }).click();
  await expect(
    page.getByRole("img", { name: "2D simulation road and vehicles" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Visual layers" }).click();
  await page.getByRole("button", { name: "Play simulation" }).click();
  await expect(
    page.getByRole("button", { name: "Pause simulation" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "RoadPatch Replay" }).click();
  await expect(
    page.getByRole("heading", { name: "Counterfactual Arena" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Rewind to event" }).click();
  await expect(
    page.getByText("Seed 17 · matched initial conditions"),
  ).toBeVisible();
  const contacts = page
    .getByRole("row")
    .filter({ hasText: "Simulated contacts" });
  await expect(contacts).toContainText("1.0");
  await expect(contacts).toContainText("0.0");
  expect(errors).toEqual([]);
});

test("compiler imports a metric road, exposes profiles, and reports missing data", async ({
  page,
}) => {
  await page.goto("/#road-compiler");
  await expect(
    page.getByRole("heading", { name: "Corridor Geometry" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Manual geometry" }).click();
  await page.getByLabel("Corridor name").fill("QA import");
  await page.getByLabel("Local points").fill("0,0\n47,0\n72,22");
  await page.getByRole("button", { name: "Load and analyse" }).click();
  await expect(
    page.getByLabel("Road corridor").locator("option:checked"),
  ).toHaveText("QA import");
  await expect(page.getByText("Elevation was not supplied.")).toBeVisible();
  await page
    .getByRole("button", { name: /Missing or uncertain speed guidance data/ })
    .click();
  await expect(
    page.getByRole("heading", {
      name: "Missing or uncertain speed guidance data",
    }),
  ).toBeVisible();
});

test("optimiser, research exports and report work end to end", async ({
  page,
}) => {
  await page.goto("/#budget-optimiser");
  await page.getByRole("button", { name: "Run optimisation" }).click();
  await expect(page.getByText("Plan evaluated on disjoint seeds.")).toBeVisible(
    { timeout: 25_000 },
  );
  await expect(
    page.getByRole("button", { name: "Compare plan" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Research Lab" }).click();
  await page.getByLabel("Paired runs per treatment").selectOption("10");
  await page.getByRole("button", { name: "Run batch experiment" }).click();
  await expect(page.getByText(/10 matched seeds per treatment/)).toBeVisible({
    timeout: 20_000,
  });
  const output = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV samples" }).click();
  expect((await output).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole("link", { name: "Engineering Reports" }).click();
  await page.getByRole("button", { name: "Generate report" }).click();
  await expect(
    page.getByText("Held-out robust loss", { exact: false }),
  ).toBeVisible();
});

test("scenario weather updates and GhostRoad fails cautiously", async ({
  page,
}) => {
  await page.goto("/#ghostroad-lab");
  await expect(
    page.getByRole("heading", { name: "GhostRoad Sensor Corridor" }),
  ).toBeVisible();
  await page.getByLabel("Sensor outage").check();
  await expect(page.getByText("Proceed with caution")).toBeVisible();
  await expect(page.getByText("Observed tracks")).toContainText("0");
  await page.getByRole("button", { name: "Scenario", exact: true }).click();
  await page.getByLabel("Environment").selectOption("rain");
  await page.getByRole("button", { name: "Apply scenario" }).click();
  await expect(page.getByText("Heavy rain").first()).toBeVisible();
});
