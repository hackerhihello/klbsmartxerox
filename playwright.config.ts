import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/browser.spec.ts",
  workers: 1,
  timeout: 90000,
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:5201",
    acceptDownloads: true,
  },
});
