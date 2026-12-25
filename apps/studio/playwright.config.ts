import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Everything is real: a fresh data folder, the Python API and the production Studio build.
process.env.ENGIMCP_HOME ??= mkdtempSync(join(tmpdir(), "engimcp-e2e-"));
const env = { ...(process.env as Record<string, string>), ENGIMCP_API_URL: "http://127.0.0.1:8799" };

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: "http://127.0.0.1:3100",
    trace: "retain-on-failure",
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: [
    { command: "uv run engimcp start --port 8799", url: "http://127.0.0.1:8799/health", env, cwd: "../..", reuseExistingServer: false },
    { command: "npx next start -H 127.0.0.1 -p 3100", url: "http://127.0.0.1:3100/connect", env, reuseExistingServer: false },
  ],
});
