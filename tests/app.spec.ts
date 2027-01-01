import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { regionOf } from "../src/lib/regions";
import { DATABASE, ROWS, test } from "./offline";

const SKYLINES = JSON.parse(readFileSync("src/data/skylines.json", "utf8")) as { id: string; windows: number[][] }[];

/** A place straight from public maps, as listed in the file. */
const once = (row: (typeof ROWS)[number]) => row[1].length > 9 && /^[A-Za-z ]+$/.test(row[1]) && ROWS.filter((r) => `${r[1]} ${r[2]} ${r[4]}`.toLowerCase().includes(row[1].toLowerCase())).length === 1;
const [LISTED, LISTED_NAME] = ROWS.find((row) => row[3] === "cafe" && once(row))!;
/** The line that says how many places there are. */
const AROUND = /^[\d,]+ places around here$/;
const matches = (count: number, text: string) => `${count} ${count === 1 ? "place" : "places"} for “${text}”`;
const meets = (count: number) => `${count} ${count === 1 ? "place" : "places"} with what you need`;

const PATHS = ["/", "/saved", "/add", "/add?new=1", "/add?place=honey-road", "/community", "/profile", "/settings", "/about", "/data-sources", "/terms", "/privacy", "/guidelines", "/submissions", "/accessibility", "/copyright", "/needs", "/sign-in", `/places/${LISTED}`];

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
  await expect(page.getByText("Not verified yet")).toBeVisible();
  await expect(page.getByText(/not answered yet/)).toHaveCount(7);
});

test("search and filters narrow the places", async ({ page }) => {
  await giveAnswers(page);
  await page.goto("/");
  const count = page.getByRole("status");
  await expect(count).toHaveText(AROUND);
  await page.getByRole("searchbox").fill("verita");
  await expect(count).toHaveText(matches(1, "verita"));
  await page.getByRole("searchbox").fill("");
  await page.getByRole("button", { name: "Filters" }).click();
  const sheet = page.getByRole("dialog", { name: "Show only places with" });
  await sheet.getByRole("checkbox", { name: "Step-free entrance" }).check();
  await sheet.getByRole("button", { name: "Show 2 places" }).click();
  await expect(sheet).toBeHidden();
  await expect(count).toHaveText(meets(2));
  await page.getByRole("button", { name: "Filters, 1 on" }).click();
  await sheet.getByRole("checkbox", { name: "All-gender restroom" }).check();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Filters, 2 on" })).toBeFocused();
  await expect(count).toHaveText(meets(0));
  await page.getByRole("region", { name: "Map", exact: true }).getByRole("button", { name: "Show all places" }).last().click();
  await expect(count).toHaveText(AROUND);
});

test("the map works from the keyboard", async ({ page }) => {
  await page.addInitScript(() => {
    const yes = { step_free_entrance: "yes" };
    localStorage.setItem("place-compass:v1", JSON.stringify({ answers: { flynn: yes, "honey-road": yes, "city-hall-park": yes } }));
  });
  const outside: string[] = [];
  page.on("request", (r) => { if (/^https?:/.test(r.url()) && !["localhost", new URL(DATABASE).hostname].includes(new URL(r.url()).hostname)) outside.push(r.url()); });
  await page.goto("/");
  const map = page.getByRole("region", { name: "Map", exact: true });
  // The map itself is drawn, not just the controls around it.
  await expect.poll(async () => (await map.locator("canvas").boundingBox())?.height ?? 0).toBeGreaterThan(500);
  // Only places with answers are counted in groups.
  await map.getByRole("button", { name: "Zoom out" }).click();
  await page.waitForTimeout(600);
  await map.getByRole("button", { name: "Zoom out" }).click();
  const group = map.getByRole("button", { name: /^3 places near/ }).first();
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
  // The chosen pin stays in sight above the card.
  await expect.poll(async () => { const pin = (await page.locator(".map-pin").boundingBox())!; return pin.y > 120 && pin.y + pin.height <= (await card.boundingBox())!.y; }).toBe(true);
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
  await expect(page.getByRole("link", { name: "August First", exact: true })).toBeVisible();
});

const PHOTO = { name: "door.png", mimeType: "image/png", buffer: readFileSync("tests/door.png") };
const noViolations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
};

const tap = async (page: Page, question: string, times: number, answer: string) => {
  const button = page.locator(".answer-button").filter({ hasText: question });
  await button.waitFor({ state: "attached" });
  await page.locator(".rainbow").evaluateAll((all: HTMLDetailsElement[]) => all.forEach((el) => { el.open = true; }));
  for (let i = 0; i < times; i++) await button.click();
  await expect(button).toHaveText(`${question}: ${answer}`);
};

test("a place already here gets answers with a date last verified", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-30T15:00:00Z"));
  await page.goto("/add?place=honey-road");
  await expect(page.locator(".question .answer-button")).toHaveCount(55);
  for (const group of await page.locator(".place-form details").all()) await group.evaluate((el: HTMLDetailsElement) => { el.open = true; });
  await expect(page.getByRole("textbox", { name: "Venue Capacity" })).toBeVisible();
  await tap(page, "Step-Free Entrance", 1, "Yes");
  await tap(page, "Accessible Indoor Restroom", 3, "Varies");
  await tap(page, "Seating Available", 4, "Unsure");
  await tap(page, "Seating Available", 1, "not set");
  await page.getByRole("button", { name: "About Step-Free Entrance" }).click();
  await expect(page.getByText("Main entrance has no stairs")).toBeInViewport({ ratio: 1 });
  await noViolations(page);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Main entrance has no stairs")).toBeHidden();
  await page.getByLabel("When did you check this?").fill("2026-12-31");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("group", { name: "One thing to fix" })).toBeFocused();
  await page.getByLabel("When did you check this?").fill("2026-12-20");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeFocused();
  await page.getByRole("link", { name: "See Honey Road" }).click();
  await expect(page.getByText("Last verified December 20, 2026")).toBeVisible();
  await expect(page.getByText("2 of 56 questions answered")).toBeVisible();
  // A later change moves only that answer's date, and answers can be re-verified.
  await page.getByRole("link", { name: "Update answers or photos" }).click();
  await tap(page, "Step-Free Entrance", 1, "No");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("link", { name: "See Honey Road" }).click();
  await expect(page.getByText("Last verified December 30, 2026")).toBeVisible();
  await page.getByRole("button", { name: "About Accessible Indoor Restroom" }).click();
  await expect(page.getByText("Last verified December 20, 2026")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByText("What the icons mean").click();
  await expect(page.getByText("Varies: It depends on the day")).toBeVisible();
  await noViolations(page);
  await page.goto("/community");
  await expect(page.getByText("1 place checked")).toBeVisible();
});

test("a new place can be added with photos and removed", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/add?new=1");
  await page.getByRole("button", { name: "Save place" }).click();
  await expect(page.getByRole("group", { name: "8 things to fix" })).toBeFocused();
  await noViolations(page);
  await page.getByRole("link", { name: "Add the place’s name." }).click();
  await expect(page.getByLabel("Name (required)")).toBeFocused();
  await page.getByLabel("Name (required)").fill("Test Cafe");
  await page.getByLabel("Description (required)").fill("A place made up for this test.");
  await page.getByLabel("Street address (required)").fill("1 Test St, Burlington, VT");
  const map = page.locator(".picker canvas");
  await expect(map).toBeVisible();
  await map.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Location chosen.")).toBeVisible();
  await page.getByLabel("Categories (required)").selectOption("Cafe");
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByText("Hours of operation").click();
  await page.getByText("Open 24 hours, every day").click();
  await tap(page, "Step-Free Entrance", 1, "Yes");
  await tap(page, "Has Restrooms", 1, "Yes");
  await page.getByLabel("Add photos").setInputFiles(PHOTO);
  await page.getByLabel("Describe photo 1 (required)").fill("A plain red door");
  await page.getByRole("checkbox", { name: /This is accurate/ }).check();
  await noViolations(page);
  await page.getByRole("button", { name: "Save place" }).click();
  await page.getByRole("link", { name: "See Test Cafe" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Test Cafe" })).toBeVisible();
  await expect(page.getByRole("img", { name: "A plain red door" })).toBeVisible();
  await expect(page.getByText("Open now")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("img", { name: "A plain red door" })).toBeVisible();
  await noViolations(page);
  await page.goto("/profile");
  await expect(page.getByRole("listitem").filter({ hasText: "Add your first place" })).toContainText("Earned");
  await expect(page.locator(".metrics div").filter({ hasText: "photo added" })).toContainText("1");
  await page.getByRole("link", { name: "Test Cafe" }).click();
  await page.getByRole("button", { name: "Remove this place" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByRole("status")).toHaveText(AROUND);
});

test("profile name, photo, badges and settings", async ({ page }) => {
  await page.goto("/profile");
  await page.getByRole("button", { name: "Edit profile" }).click();
  await page.getByLabel("Display name").fill("Sam");
  await page.getByLabel("Add photo").setInputFiles(PHOTO);
  await expect(page.getByRole("img", { name: "Your profile photo" })).toBeVisible();
  await noViolations(page);
  await page.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(page.getByText("Sam", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Your profile photo" })).toBeVisible();

  const track = page.getByRole("list", { name: "Badges" });
  const next = page.getByRole("button", { name: "Next badges" });
  for (let i = 0; i < 5 && (await next.getAttribute("aria-disabled")) === "false"; i++) {
    await next.click();
    await page.waitForTimeout(500);
  }
  expect(await track.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
  await expect(next).toHaveAttribute("aria-disabled", "true");

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Extra large" }).check();
  await page.getByRole("radio", { name: "List" }).check();
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/settings", "/profile", "/add?new=1", "/places/flynn", "/"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("data-text", "largest");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(320);
  }
  await expect(page.locator(".explore.show-list")).toBeVisible();
  await page.goto("/settings");
  const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download my data" }).click()]);
  expect(JSON.parse(readFileSync((await file.path())!, "utf8"))).toMatchObject({ name: "Sam", photos: [{ id: "me" }] });
  await page.getByRole("button", { name: "Clear my data" }).click();
  await page.getByRole("button", { name: "Clear everything" }).click();
  await expect(page.getByText("Your data was cleared.")).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByText("Add your name")).toBeVisible();
  await expect(page.getByRole("img", { name: "Your profile photo" })).toHaveCount(0);
});

test("my needs filter the places", async ({ page }) => {
  await giveAnswers(page);
  await page.goto("/needs");
  await page.getByRole("checkbox", { name: "Accessible restroom" }).check();
  await page.getByRole("link", { name: "Show places" }).click();
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("checkbox", { name: "Everything in my needs" }).check();
  await page.getByRole("button", { name: "Show 1 place" }).click();
  await expect(page.getByRole("status")).toHaveText(meets(1));
});

test("places from public maps are small pins, and stand out once someone answers", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(AROUND);
  const map = page.getByRole("region", { name: "Map", exact: true });
  // Nobody has added anything yet, so every pin is small and no group has a count.
  const quiet = map.locator(".map-pin.quiet");
  await expect(quiet.first()).toBeVisible();
  await expect(map.locator(".map-pin:not(.quiet), .map-group")).toHaveCount(0);
  await expect(map.getByText("Zoom in to see more places")).toBeHidden();
  await map.getByRole("button", { name: "Zoom out" }).click();
  await expect(map.getByText("Zoom in to see more places")).toBeVisible();
  await expect(quiet).toHaveCount(0);
  await map.getByRole("button", { name: "Go back to the start" }).click();
  await expect(map.locator('[data-ids^="osm-"], [data-ids^="ov-"]').first()).toBeVisible();
  await expect(map.getByText("Zoom in to see more places")).toBeHidden();
  await page.waitForTimeout(800); // The zoom has finished, so no pin is being replaced.
  // Small pins never cover each other, and each is big enough to tap.
  const spots = await quiet.evaluateAll((pins) => pins.map((pin) => { const { x, y, width } = pin.getBoundingClientRect(); return { x, y, width }; }));
  for (const [i, a] of spots.entries()) {
    expect(a.width).toBeGreaterThanOrEqual(24);
    for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(30);
  }
  await noViolations(page);

  // Both searches find it, even from far out.
  await page.getByRole("searchbox").fill(LISTED_NAME);
  await expect(page.getByRole("status")).toHaveText(matches(1, LISTED_NAME));
  const card = page.locator(".place-card");
  await expect(card.getByRole("heading", { name: LISTED_NAME })).toBeVisible();
  await expect(card.getByText("From public maps.")).toBeVisible();
  await expect(map.locator(`.quiet[data-ids="${LISTED}"]`)).toBeVisible();
  await card.getByRole("link", { name: "Add the first ones" }).click();
  await tap(page, "Step-Free Entrance", 1, "Yes");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("link", { name: `See ${LISTED_NAME}` }).click();
  await expect(page.getByText("1 of 56 questions answered")).toBeVisible();
  await expect(page).toHaveTitle(`${LISTED_NAME} | Place Compass`);

  // It now stands out without zooming in, and its answers show without the database.
  await page.route(`${DATABASE}*`, (route) => route.abort());
  await page.goto("/");
  await expect(map.locator(`.map-pin:not(.quiet)[data-ids="${LISTED}"]`)).toHaveCount(1);
  await expect(page.getByRole("status")).toHaveText("1 place around here");
  await expect(map.getByText("Places from public maps couldn’t be loaded")).toBeVisible();
  await page.goto("/community");
  await expect(page.getByText("1 place checked")).toBeVisible();
});

test("the list shows places from public maps a part at a time", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(AROUND);
  if (await page.getByRole("button", { name: "List", exact: true }).isVisible()) await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByRole("region", { name: "List of places" });
  await expect(list.locator(".tile")).toHaveCount(40);
  await list.getByRole("button", { name: /^Show 40 more of/ }).click();
  await expect(list.locator(".tile")).toHaveCount(80);
  await expect(list.locator(".tile").nth(40).getByRole("link").first()).toBeFocused();
  await page.getByRole("searchbox").fill(LISTED_NAME);
  await expect(list.getByRole("link", { name: LISTED_NAME })).toHaveCount(1);
});

test("what was kept for a starter place moves to its public-map place", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("place-compass:v1", JSON.stringify({ saved: ["flynn"], checks: { flynn: { answers: { step_free_entrance: "yes" }, dates: { step_free_entrance: "2026-12-30" } } } }));
  });
  await page.goto("/places/flynn");
  await expect(page).toHaveURL(/\/places\/ov-9a81a9fd/);
  await expect(page.getByRole("heading", { level: 1, name: "The Flynn" })).toBeVisible();
  await expect(page.getByText("1 of 56 questions answered")).toBeVisible();
  await page.goto("/saved");
  await expect(page.getByRole("link", { name: "The Flynn" })).toHaveCount(1);
  await page.goto("/");
  const map = page.getByRole("region", { name: "Map", exact: true });
  await expect(map.locator('.map-pin:not(.quiet)[data-ids^="ov-9a81a9fd"]')).toHaveCount(1);
  await expect(page.getByRole("status")).toHaveText(AROUND);
});

test("search and the list keep loading from the database", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(AROUND);
  const asked: { page: number; near_lon: number }[] = [];
  page.on("request", (r) => { if (r.url() === `${DATABASE}search_places`) asked.push(r.postDataJSON()); });
  await page.getByRole("searchbox").fill("restaurant");
  await expect(page.getByRole("status")).toHaveText(/^\d+ places for “restaurant”$/);
  if (await page.getByRole("button", { name: "List", exact: true }).isVisible()) await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByRole("region", { name: "List of places" });
  await expect(list.locator(".tile")).toHaveCount(40);
  await list.getByRole("button", { name: /^Show 40 more of/ }).click();
  await expect(list.locator(".tile")).toHaveCount(80);
  await expect(list.locator(".tile").nth(40).getByRole("link").first()).toBeFocused();
  // One request for each page, with the middle of the map rounded to about a kilometer.
  expect(asked.map(({ page: number, near_lon }) => [number, near_lon])).toEqual([[0, -73.21], [1, -73.21]]);
  await list.locator(".tile").first().getByRole("link").first().click();
  await expect(page.getByText(/, VT$/).first()).toBeVisible();
});

test("without the database, the app says so and keeps working", async ({ page }) => {
  await page.route(`${DATABASE}*`, (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".map-hint")).toHaveText("Places from public maps couldn’t be loaded");
  await page.goto(`/places/${LISTED}`);
  await expect(page.getByRole("heading", { level: 1, name: "This place couldn’t be loaded" })).toBeVisible();
  await page.goto("/add");
  await expect(page.getByText("Places couldn’t be loaded, so some may be missing.")).toBeVisible();
});

/** The one nearest to where the map opens, so it is on the screen. */
const away = (r: (typeof ROWS)[number]) => Math.hypot((r[5] + 73.2128) * 0.71, r[6] - 44.4778);
const OSM_ROW = ROWS.filter((r) => /^osm-[nwr]\d+$/.test(r[0]) && once(r)).sort((a, b) => away(a) - away(b))[0];
const OSM_FILE = `**/openstreetmap/${OSM_ROW[0].slice(-2)}.json`;
const giveFacts = async (page: Page) => {
  const [id, name, type, icon, , lon, lat] = OSM_ROW;
  await page.route(OSM_FILE, (route) => route.fulfill({ json: { [id.slice(4)]: { edited: "2024-05-06", facts: { wheelchair: "sometimes", has_restrooms: "yes", cash_payment: "no", made_up: "yes" }, note: "One low step at the front" } } }));
  await page.route("**/openstreetmap/map.json", (route) => route.fulfill({ json: [[id.slice(4), name, type, icon, "", "Burlington", "VT", lon, lat, "sometimes", 1, 0, 0]] }));
};

test("OpenStreetMap facts have their own box and never count as answers", async ({ page }) => {
  const [id] = OSM_ROW;
  await giveFacts(page);
  await page.goto(`/places/${id}`);
  const box = page.getByRole("region", { name: "From OpenStreetMap" });
  await expect(box.getByRole("listitem")).toHaveText([/^Wheelchair access: Varies/, /^Has Restrooms: Yes/, /^Cash Payment Accepted: No/]);
  await expect(box.getByText("last edited May 6, 2024")).toBeVisible();
  await expect(box.getByText("“One low step at the front”")).toBeVisible();
  await expect(page.locator(".hero-empty img")).toHaveAttribute("src", /-sometimes-restroom-unchecked\.svg$/);
  await expect(page.getByText("No answers yet")).toBeVisible();
  await expect(page.getByText("Not verified yet")).toBeVisible();
  await noViolations(page);
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // Without the file, the page still works.
  await page.route(OSM_FILE, (route) => route.abort());
  await page.reload();
  await expect(page.getByText("No answers yet")).toBeVisible();
  await expect(box).toHaveCount(0);
});

test("the map shows OpenStreetMap facts on dashed pins, outside groups", async ({ page }) => {
  const [id, name] = OSM_ROW;
  await giveFacts(page);
  await page.goto("/");
  const map = page.getByRole("region", { name: "Map", exact: true });
  const pin = map.locator(`.map-pin[data-ids="${id}"]`);
  // It stands out before the map is close enough for unknown places, and no group counts it.
  await expect(map.locator(".map-pin.quiet").first()).toBeVisible();
  for (let i = 0; i < 2; i++) { await map.getByRole("button", { name: "Zoom out" }).click(); await page.waitForTimeout(600); }
  await expect(map.locator(".map-pin.quiet")).toHaveCount(0);
  await expect(pin).toHaveClass("map-pin facts");
  await expect(pin.locator("img")).toHaveAttribute("src", /-sometimes-restroom-unchecked\.svg$/);
  await expect(pin).toHaveAccessibleName(/Not checked here\. OpenStreetMap says: Wheelchair access: Varies\. Has restrooms$/);
  await expect(map.locator(".map-group")).toHaveCount(0);
  await pin.focus();
  await page.keyboard.press("Enter");
  const card = page.locator(".place-card");
  await expect(card.getByRole("heading", { name: "From OpenStreetMap, not checked here" })).toBeVisible();
  await expect(card.getByRole("listitem").filter({ hasText: "Wheelchair access" })).toContainText("Varies");
  await noViolations(page);
  await card.getByRole("link", { name: "About these facts" }).click();
  await expect(page.getByRole("region", { name: "From OpenStreetMap" }).getByRole("heading")).toBeInViewport();

  await page.goto("/");
  await page.getByRole("searchbox").fill(name);
  await expect(pin).toHaveClass("map-pin facts");

  // Someone's own answer replaces all of OpenStreetMap's on the pin.
  await page.goto(`/add?place=${id}`);
  await tap(page, "Step-Free Entrance", 1, "Yes");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.getByRole("link", { name: `See ${name}` }).click();
  await page.goto("/");
  await expect(pin).toHaveClass("map-pin");
  await expect(pin.locator("img")).toHaveAttribute("src", /-step-free\.svg$/);
});

test("filters include OpenStreetMap facts, marked as not checked", async ({ page }) => {
  await giveAnswers(page);
  await giveFacts(page);
  const [id, name] = OSM_ROW;
  await page.goto("/");
  const sheet = page.getByRole("dialog", { name: "Show only places with" });
  await page.getByRole("button", { name: "Filters" }).click();
  await sheet.getByRole("checkbox", { name: "Has restrooms" }).check();
  await expect(sheet.getByText("1 of these is not checked here.")).toBeVisible();
  await noViolations(page);
  await sheet.getByRole("button", { name: "Show 3 places" }).click();
  await expect(page.getByRole("status")).toHaveText("3 places with what you need. 1 not checked here");
  // A search inside the filter still says it, and shows the dashed pin.
  await page.getByRole("searchbox").fill(name);
  await expect(page.getByRole("status")).toHaveText(`${matches(1, name)}. Not checked here`);
  await expect(page.locator(`.map-pin.facts[data-ids="${id}"]`)).toBeVisible();
  await page.getByRole("searchbox").fill("");
  if (await page.getByRole("button", { name: "List", exact: true }).isVisible()) await page.getByRole("button", { name: "List", exact: true }).click();
  // Checked places come first, however near the others are.
  const tiles = page.getByRole("region", { name: "List of places" }).locator(".tile");
  await expect(tiles).toHaveCount(3);
  await expect(tiles.nth(2)).toContainText(name);
  await expect(tiles.nth(2)).toContainText("Not checked here. OpenStreetMap says: Wheelchair access: Varies. Has restrooms");
  await noViolations(page);

  // "Varies" is not a yes, as with people's answers.
  await page.getByRole("button", { name: "Filters, 1 on" }).click();
  await sheet.getByRole("checkbox", { name: "Step-free entrance" }).check();
  await sheet.getByRole("button", { name: "Show 2 places" }).click();
  await expect(page.getByRole("status")).toHaveText(meets(2));
});

test("each town shows its own skyline, lit from the ground floor up", async ({ page }) => {
  for (const { id, windows } of SKYLINES) expect(windows.map(([, y]) => y), id).toEqual(windows.map(([, y]) => y).sort((a, b) => b - a));
  const at = (lat: number, lon: number) => regionOf({ lat, lon });
  expect(at(42.36, -71.06)).toEqual({ name: "Boston", skyline: "boston" });
  expect(at(42.377, -71.117).name).toBe("Cambridge");
  expect(at(42.636, -71.314)).toEqual({ name: "Lowell", skyline: "shared-mill-city" });
  expect(at(41.67, -70.3)).toEqual({ skyline: "shared-harbor-town" }); // Cape Cod
  expect(at(43.65, -72.32)).toEqual({ skyline: "shared-village-green" }); // Lebanon, New Hampshire
  expect(at(44.8, -68.78)).toEqual({ skyline: undefined }); // Bangor
  const used = new Set<string | undefined>();
  for (let lat = 41; lat < 45.3; lat += 0.02) for (let lon = -73.7; lon < -67; lon += 0.02) used.add(at(lat, lon).skyline);
  for (const { id } of SKYLINES) expect(used, id).toContain(id);

  // Three places in Burlington count there. The one in Boston does not.
  await page.addInitScript(() => {
    const spots = [[-73.213, 44.477], [-73.21, 44.48], [-73.22, 44.47], [-71.06, 42.36]];
    const kept = spots.map(([lon, lat], i) => ({ id: `osm-n${i + 1}`, name: `Place ${i}`, type: "Cafe", icon: "cafe", address: "", lon, lat }));
    const checks = Object.fromEntries(kept.map(({ id }) => [id, { answers: { step_free_entrance: "yes" }, dates: { step_free_entrance: "2026-12-30" } }]));
    localStorage.setItem("place-compass:v1", JSON.stringify({ saved: [], checks, kept }));
  });
  await page.goto("/community");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Burlington");
  await expect(page.getByText("3 places checked")).toBeVisible();
  const picture = page.getByRole("img", { name: /^Burlington at night/ });
  const lit = await picture.locator("rect").evaluateAll((all) => all.map((w) => w.getAttribute("fill") === "#FFD34E"));
  expect(lit).toEqual(lit.map((_, i) => i < 4)); // 3 of 25 places, 34 windows
  await noViolations(page);
});
