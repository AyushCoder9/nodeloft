import { defineConfig, devices } from "@playwright/test";
const url = process.env.E2E_URL ?? "http://localhost:3101";
export default defineConfig({
  testDir: "tests/e2e", timeout: 60_000, expect: { timeout: 12_000 }, fullyParallel: false, workers: 1, retries: process.env.CI ? 1 : 0, reporter: [["list"]],
  use: { baseURL: url, trace: "retain-on-failure", viewport: { width: 1360, height: 850 } },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 850 } } }],
  ...(process.env.E2E_URL ? {} : { webServer: { command: "rm -rf .data-e2e .workflow-data-e2e && AI_MODE=test APP_URL=http://localhost:3101 LOCAL_DATA_DIR=.data-e2e WORKFLOW_LOCAL_DATA_DIR=.workflow-data-e2e PORT=3101 npx next start -p 3101", url: "http://localhost:3101/api/health", timeout: 60_000, reuseExistingServer: false } }),
});
