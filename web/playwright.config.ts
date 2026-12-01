import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 2,
  use: {
    locale: "en-GB",
    timezoneId: "UTC",
    baseURL: "http://127.0.0.1:5190",
    launchOptions: { executablePath: process.env["CHROME"] },
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5190 --strictPort",
    url: "http://127.0.0.1:5190/satchel/",
    reuseExistingServer: false,
    env: { SATCHEL_BASE: "/satchel/" },
  },
});
