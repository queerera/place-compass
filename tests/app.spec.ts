import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PATHS = ["/", "/saved", "/add", "/add?place=mill-bakery", "/community", "/profile", "/needs", "/places/riverside-library"];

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

test("filters narrow the places", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("8 places, nearest first");
  await page.getByRole("button", { name: "Accessible restroom", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("3 places, nearest first");
  await page.getByRole("searchbox").fill("library");
  await expect(page.getByRole("status")).toHaveText("1 place, nearest first");
});

test("a saved place stays after a reload", async ({ page }) => {
  await page.goto("/places/corner-cafe");
  await page.getByRole("button", { name: "Save Corner Cafe" }).click();
  await page.goto("/saved");
  await page.reload();
  await expect(page.getByRole("link", { name: "Corner Cafe" })).toBeVisible();
});

test("answering questions updates the place, the town and the badge", async ({ page }) => {
  await page.goto("/add?place=mill-bakery");
  for (let i = 0; i < 5; i++) {
    await page.getByRole("radio", { name: "Yes" }).check();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  }
  await page.getByRole("button", { name: "Save answers" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeFocused();
  await page.goto("/community");
  await expect(page.getByText("7 of 8 places checked")).toBeVisible();
  await page.goto("/profile");
  await expect(page.getByRole("listitem").filter({ hasText: "Restroom Scout" })).toContainText("Earned");
  await page.getByRole("button", { name: "Clear my data" }).click();
  await page.getByRole("button", { name: "Clear everything" }).click();
  await expect(page.getByRole("status")).toHaveText("Your data was cleared.");
  await page.goto("/community");
  await expect(page.getByText("6 of 8 places checked")).toBeVisible();
});

test("my needs filter the places", async ({ page }) => {
  await page.goto("/needs");
  await page.getByRole("checkbox", { name: "All-gender restroom" }).check();
  await page.getByRole("link", { name: "Show places" }).click();
  await page.getByRole("button", { name: "Meets my needs" }).click();
  await expect(page.getByRole("status")).toHaveText("3 places, nearest first");
});
