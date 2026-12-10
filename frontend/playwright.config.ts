import { defineConfig } from "@playwright/test";

const external = process.env.ROADPATCH_TEST_URL;
const chromium = process.env.ROADPATCH_CHROMIUM;
export default defineConfig({
  testDir: "tests",
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL: external || "http://127.0.0.1:3000",
    viewport: { width: 1440, height: 1000 },
    launchOptions: {
      executablePath: chromium,
      args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
    },
  },
  webServer: external
    ? undefined
    : {
        command:
          "./.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 3000",
        cwd: "..",
        url: "http://127.0.0.1:3000/api/health",
        reuseExistingServer: !process.env.CI,
      },
});
