import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4180";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  use: { baseURL, trace: "retain-on-failure", reducedMotion: "reduce" },
  webServer: [
    {
      command: "node tests/fixture-backend.mjs",
      url: "http://127.0.0.1:4181/health",
      reuseExistingServer: false,
    },
    {
      command: "npm run start -- --hostname 127.0.0.1 --port 4180",
      url: baseURL,
      reuseExistingServer: false,
      env: {
        AIBUS_API_URL: "http://127.0.0.1:4181/api/v1",
        AIBUS_WEB_ORIGIN: baseURL,
      },
    },
  ],
});
