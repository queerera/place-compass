import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PATHS = ["/", "/saved", "/add", "/add?place=honey-road", "/community", "/profile", "/needs", "/places/fletcher-free-library"];

for (const path of PATHS) {
  test(`${path} passes the automatic accessibility checks and fits`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
    // WCAG 1.4.10: no sideways scrolling at 320 pixels wide.
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

const giveAnswers = (page: Page) =>
  page.addInitScript(() => {
    const yes = { step_free_entrance: "yes", has_restrooms: "yes", accessible_restroom: "yes" };
    localStorage.setItem("place-compass:v1", JSON.stringify({ saved: [], needs: [], answers: { flynn: yes, echo: { ...yes, accessible_restroom: "no" } } }));
  });

test("real places start without answers", async ({ page }) => {
  await page.goto("/places/flynn");
  await expect(page.getByText("No answers yet")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Not answered yet" })).toHaveCount(5);
});

test("search and filters narrow the places", async ({ page }) => {
  await giveAnswers(page);
  await page.goto("/");
  const count = page.getByRole("status");
  await expect(count).toHaveText("33 popular places in Burlington");
  await page.getByRole("searchbox").fill("verita");
  await expect(count).toHaveText("1 popular place in Burlington");
  await page.getByRole("searchbox").fill("");
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Show only places with" });
  await sheet.getByRole("checkbox", { name: "Step-free entrance" }).check();
  await sheet.getByRole("button", { name: "Show 2 places" }).click();
  await expect(sheet).toBeHidden();
  await expect(count).toHaveText("2 popular places in Burlington");
  await page.getByRole("button", { name: "Filters, 1 on" }).click();
  await sheet.getByRole("checkbox", { name: "All-gender restroom" }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Filters, 2 on" })).toBeFocused();
  await expect(count).toHaveText("0 popular places in Burlington");
  await page.getByRole("region", { name: "Map", exact: true }).getByRole("button", { name: "Show all places" }).last().click();
  await expect(count).toHaveText("33 popular places in Burlington");
});

test("the map works from the keyboard", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== "localhost") outside.push(r.url()); });
  await page.goto("/");
  const map = page.getByRole("region", { name: "Map", exact: true });
  // The map itself is drawn, not just the controls around it.
  await expect.poll(async () => (await map.locator("canvas").boundingBox())?.height ?? 0).toBeGreaterThan(500);
  const group = map.getByRole("button", { name: /places near/ }).first();
  await group.focus();
  await page.keyboard.press("Enter");
  // The group is gone, so focus moves to something that was inside it.
  await expect(map.locator("[data-ids]:focus")).toHaveCount(1);
  await page.getByRole("searchbox").fill("flynn center");
  await page.getByRole("searchbox").fill("the flynn");
  const pin = map.getByRole("button", { name: /^The Flynn, Theater/ });
  await pin.focus();
  await page.keyboard.press("Enter");
  await expect(pin).toHaveAttribute("aria-pressed", "true");
  await expect(map.getByRole("heading", { name: "The Flynn" })).toBeVisible();
  await map.getByRole("button", { name: "Close The Flynn" }).focus();
  await page.keyboard.press("Enter");
  await expect(map.getByRole("heading", { name: "The Flynn" })).toBeHidden();
  await expect(pin).toBeFocused();
  expect(outside).toEqual([]);
});

test("swiping down closes a place card", async ({ page, hasTouch, viewport }) => {
  test.skip(!hasTouch, "Phones only");
  await page.goto("/");
  await page.getByRole("searchbox").fill("the flynn");
  const card = page.locator(".place-card");
  await expect(card.getByRole("heading", { name: "The Flynn" })).toBeVisible();
  const map = (await page.locator(".explore-map canvas").boundingBox())!;
  expect(map.y).toBe(0);
  expect(map.width).toBe(viewport!.width);
  expect(map.height).toBeGreaterThan(viewport!.height * 0.85);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);

  const finger = await page.context().newCDPSession(page);
  const swipe = async (distance: number) => {
    const box = (await card.boundingBox())!;
    const y = box.y + 30;
    await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 120, y }] });
    for (let i = 1; i <= 6; i++) {
      await page.waitForTimeout(25);
      await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 120, y: y + (distance * i) / 6 }] });
    }
    await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await swipe(30);
  await expect(card).toBeVisible();
  await page.waitForTimeout(300);
  await swipe(130);
  await expect(card).toBeHidden();
});

test("the filter panel passes the automatic accessibility checks", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Filters" }).click();
  await page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
});

test("a saved place stays after a reload", async ({ page }) => {
  await page.goto("/places/august-first");
  await page.getByRole("button", { name: "Save August First" }).click();
  await page.goto("/saved");
  await page.reload();
  await expect(page.getByRole("link", { name: "August First" })).toBeVisible();
});

test("answering questions updates the place, the town and the badge", async ({ page }) => {
  await page.goto("/add?place=honey-road");
  for (let i = 0; i < 5; i++) {
    await page.getByRole("radio", { name: "Yes" }).check();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  }
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeFocused();
  await page.goto("/community");
  await expect(page.getByText("1 of 33 places checked")).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByRole("listitem").filter({ hasText: "Restroom Scout" })).toContainText("Earned");
  await page.getByRole("button", { name: "Clear my data" }).click();
  await page.getByRole("button", { name: "Clear everything" }).click();
  await expect(page.getByRole("status")).toHaveText("Your data was cleared.");
  await page.goto("/community");
  await expect(page.getByText("0 of 33 places checked")).toBeVisible();
});

test("my needs filter the places", async ({ page }) => {
  await giveAnswers(page);
  await page.goto("/needs");
  await page.getByRole("checkbox", { name: "Accessible restroom" }).check();
  await page.getByRole("link", { name: "Show places" }).click();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("checkbox", { name: "Everything in my needs" }).check();
  await page.getByRole("button", { name: "Show 1 place" }).click();
  await expect(page.getByRole("status")).toHaveText("1 popular place in Burlington");
});
