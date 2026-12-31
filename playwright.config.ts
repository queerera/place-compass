import { defineConfig, devices } from "@playwright/test";

const port = 3107;
/** A second copy of the app, with a password set. */
const locked = 3108;

export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  use: { baseURL: `http://localhost:${port}`, channel: process.env.PLAYWRIGHT_CHANNEL },
  projects: [
    { name: "phone", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL, viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: "computer", use: { ...devices["Desktop Chrome"], channel: process.env.PLAYWRIGHT_CHANNEL } },
  ],
  webServer: [
    { command: `npm run start -- -p ${port}`, port, reuseExistingServer: false, env: { APP_PASSWORD: "" } },
    { command: `npm run start -- -p ${locked}`, port: locked, reuseExistingServer: false, env: { APP_PASSWORD: "only for tests" } },
  ],
});
