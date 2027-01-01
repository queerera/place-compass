import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { lockScreen } from "../src/lib/lockScreen";
import { test } from "./offline";

test.use({ baseURL: "http://localhost:3108" });
const PASSWORD = "only for tests";

test("nothing is served without the password", async ({ request }) => {
  for (const path of ["/", "/settings", "/places/flynn", "/openstreetmap/00.json", "/openstreetmap/map.json", "/logo.svg", "/lock/../openstreetmap/00.json", "/_next/static/none.js", "/_next/image?url=%2Flogo.svg&w=64&q=75"]) {
    const answer = await request.get(path);
    expect(answer.status(), path).toBe(/^\/(settings|places\/flynn)?$/.test(path) ? 200 : 401);
    expect(await answer.text(), path).toContain("This test version is locked");
    expect(answer.headers()["cache-control"], path).toBe("no-store");
    expect(answer.headers()["x-frame-options"], path).toBe("DENY");
  }
  expect(await (await request.get("/", { headers: { cookie: `place-compass-key=${"0".repeat(64)}` } })).text()).toContain("This test version is locked");
  expect((await request.get("/lock/open-door.mp4", { headers: { range: "bytes=0-99" } })).status()).toBe(206);
});

test("icons and the share image load without the password", async ({ page, request }) => {
  await page.goto("/places/flynn");
  const image = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image).toMatch(/^https:/);
  const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(icons).toHaveLength(4);
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  for (const path of [new URL(image!).pathname, ...icons, ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
    const answer = await request.get(path);
    expect(answer.status(), path).toBe(200);
    expect(answer.headers()["content-type"], path).not.toContain("text/html");
  }
});

test("the password opens the page people came for, and stays open", async ({ page }) => {
  await page.goto("/settings?from=test");
  const field = page.getByLabel("Password", { exact: true });
  await field.fill("not it");
  await page.keyboard.press("Enter");
  await expect(field).toHaveAccessibleDescription("That password isn’t right. Check it and try again.");
  await expect(field).toBeFocused();
  await page.getByRole("checkbox", { name: "Show password" }).check();
  await field.fill(`${PASSWORD} `);
  await expect(field).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Open Place Compass" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expect(page).toHaveURL(/\/settings\?from=test$/);
  const [cookie] = await page.context().cookies();
  expect(cookie).toMatchObject({ name: "place-compass-key", httpOnly: true, sameSite: "Lax" });
  expect(cookie.value).not.toContain(PASSWORD);
  await page.goto("/");
  await expect(page.getByRole("searchbox")).toBeVisible();
});

test("the lock screen passes the automatic accessibility checks and fits", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Open Place Compass" })).toBeInViewport({ ratio: 1 });
  for (const wrong of [false, true]) {
    if (wrong) {
      await page.getByLabel("Password", { exact: true }).fill("not it");
      await page.keyboard.press("Enter");
      await expect(page).toHaveTitle(/^Error/);
    }
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("the animation can be paused, and waits for people who want less motion", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Pause animation" }).click();
  await expect(page.getByRole("button", { name: "Play animation" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.getByRole("button", { name: "Play animation" })).toBeVisible();
  expect(await page.locator("video").evaluate((v: HTMLVideoElement) => [v.paused, v.currentTime, !!v.poster])).toEqual([true, 0, true]);
});

// Only Vercel counts tries, so this checks the page that people see then.
test("after too many tries, the page says how long to wait", async ({ page }) => {
  await page.route("**/too-many", (route) => route.fulfill({ status: 429, contentType: "text/html; charset=utf-8", body: lockScreen("tooMany") }));
  await page.goto("/too-many");
  await expect(page).toHaveTitle(/^Error: too many tries/);
  await expect(page.getByLabel("Password", { exact: true })).toHaveAccessibleDescription(/Wait 10 minutes/);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
});
