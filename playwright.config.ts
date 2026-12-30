import { defineConfig, devices } from "@playwright/test";

const port = 3107;

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  use: { baseURL: `http://localhost:${port}`, channel: process.env.PLAYWRIGHT_CHANNEL },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL, viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: "computer", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL } },
  ],
  webServer: { command: `npm run start -- -p ${port}`, port, reuseExistingServer: false },
});
