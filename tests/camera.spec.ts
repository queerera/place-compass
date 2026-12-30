import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { FRAME_SIDE, Tracker, type Frame } from "../src/lib/tracker";

/** Stands in for a phone camera: a made-up shop front, seen by a phone that sways from side to side. */
test.use({ permissions: ["camera"], launchOptions: { args: ["--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${process.cwd()}/tests/camera.mjpeg`] } });

const noViolations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
};
const openCamera = async (page: Page) => {
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(/\d,\d{3} places near/); // The places have loaded.
  await page.getByRole("searchbox").fill("the flynn");
  await page.locator(".place-card").getByRole("button", { name: "Add photo of The Flynn" }).click();
  await expect(page.getByRole("dialog", { name: "Add photo" })).toBeVisible();
};

test("labels follow what they point at", () => {
  // A picture with something different everywhere, and a camera that pans across it by a known amount.
  const world = Array.from({ length: 300 * 300 }, (_, i) => { const x = i % 300, y = Math.floor(i / 300); return 128 + 50 * Math.sin(x / 7 + Math.sin(y / 11) * 3) + 50 * Math.sin(y / 9 + x / 23); });
  const view = (left: number, top: number, brighter = 0): Frame => {
    const gray = new Float32Array(120 * FRAME_SIDE);
    for (let y = 0; y < FRAME_SIDE; y++) for (let x = 0; x < 120; x++) gray[y * 120 + x] = world[(y + top) * 300 + x + left] + brighter;
    return { width: 120, height: FRAME_SIDE, gray };
  };
  const tracker = new Tracker();
  tracker.next(view(60, 60));
  tracker.place("entrance", { x: 0.5, y: 0.5 });
  let left = 60, top = 60;
  const check = () => {
    const spot = tracker.spots().get("entrance")!;
    expect(Math.abs(spot.x * 120 - (60 - (left - 60)))).toBeLessThanOrEqual(2);
    expect(Math.abs(spot.y * FRAME_SIDE - (80 - (top - 60)))).toBeLessThanOrEqual(2);
  };
  for (let i = 0; i < 25; i++) { left += 4; if (i % 2) top += 2; tracker.next(view(left, top, i)); check(); }
  // It is out of view by now, and is found again on the way back.
  expect(tracker.spots().get("entrance")!.x).toBeLessThan(0);
  for (let i = 0; i < 25; i++) { left -= 4; if (i % 2) top -= 2; tracker.next(view(left, top)); check(); }
});

test("a photo is taken with labels, and its answers are saved", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => { if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== "localhost") outside.push(r.url()); });
  await openCamera(page);
  const camera = page.getByRole("dialog");
  // The view covers the whole camera screen, and the label buttons are stacked on the right.
  const whole = (await camera.boundingBox())!;
  await expect(camera.getByRole("button", { name: "Other" })).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => { const view = (await camera.locator("video").boundingBox())!; return view.width >= whole.width - 1 && view.height >= whole.height - 1; }).toBe(true);
  const [first, last] = [(await camera.getByRole("button", { name: "Entrance" }).boundingBox())!, (await camera.getByRole("button", { name: "Other" }).boundingBox())!];
  expect(first.x).toBe(last.x);
  expect(first.x).toBeGreaterThan(whole.x + whole.width / 2);
  await camera.getByRole("button", { name: "Entrance" }).click();
  const label = camera.locator(".photo-label", { hasText: "Entrance" });
  const spots = new Set<string | null>();
  await expect.poll(async () => spots.add(await label.getAttribute("style")).size).toBeGreaterThan(5);
  await noViolations(page);
  await camera.getByRole("button", { name: "Restroom" }).click();
  await expect(camera.getByText("Make sure nobody is in the picture.")).toBeVisible();
  await camera.getByRole("button", { name: "Entrance, labeled" }).click();
  await camera.getByRole("button", { name: "Take photo" }).click();

  await expect(page.getByRole("dialog", { name: "Check your photo" })).toBeVisible();
  await camera.getByRole("button", { name: "Remove Restroom label" }).click();
  await expect(camera.getByRole("group", { name: "Is there a sit-down toilet visitors can use?" })).toHaveCount(0);
  await expect(camera.getByLabel("Describe the photo (required)")).toHaveValue("Entrance at The Flynn");
  // Arrow keys and taps both move a label.
  const entrance = camera.locator(".photo-label button", { hasText: "Entrance" });
  const before = await label.getAttribute("style");
  await entrance.focus();
  await page.keyboard.press("ArrowDown");
  expect(await label.getAttribute("style")).not.toBe(before);
  const box = (await camera.locator(".labeled").boundingBox())!;
  await camera.getByRole("img").click({ position: { x: 60, y: box.height - 15 } }); // Well below the label, wherever the sway left it.
  const style = (await label.getAttribute("style"))!;
  expect(parseFloat(style.match(/left: ([\d.]+)/)![1])).toBeCloseTo((60 / box.width) * 100, 0);
  await camera.getByRole("group", { name: "Can you get in without a step?" }).getByRole("button", { name: "Yes" }).click();
  await camera.getByText("Add a label").click();
  await camera.getByRole("button", { name: "Other" }).click();
  await camera.getByRole("button", { name: "Save photo" }).click();
  await expect(camera.getByLabel("What is it?")).toBeFocused();
  await camera.getByLabel("What is it?").fill("Doorbell");
  await noViolations(page);
  await camera.getByRole("button", { name: "Save photo" }).click();

  const card = page.locator(".place-card");
  await expect(card.getByText("Photo saved on this device")).toBeVisible();
  expect((await card.getByText("Photo saved on this device").boundingBox())!.height).toBeGreaterThan(15);
  await expect(card.getByRole("button", { name: "Add photo of The Flynn" })).toBeFocused();
  await expect(card.getByRole("listitem").filter({ hasText: "Step-free entrance" })).toContainText("Yes");
  await expect(card.getByRole("listitem").filter({ hasText: "Accessible restroom" })).toContainText("Not answered yet");
  await card.getByRole("link", { name: "View details" }).click();
  await expect(page.getByRole("img", { name: "Entrance and Doorbell at The Flynn" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Labels on this picture" })).toHaveText("EntranceDoorbell");
  await noViolations(page);
  expect(outside).toEqual([]);
});

test("without a camera, a photo can be chosen and labeled", async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("", "NotAllowedError")); });
  await openCamera(page);
  await expect(page.getByText("The camera is blocked.")).toBeVisible();
  await noViolations(page);
  for (let i = 1; i <= 3; i++) {
    await page.getByLabel("Choose photo").setInputFiles("tests/door.png");
    await expect(page.getByLabel("When was it taken?")).toBeVisible();
    await page.getByRole("button", { name: "Save photo" }).click();
    await expect(page.getByLabel("Describe the photo (required)")).toBeFocused();
    await page.getByRole("button", { name: "Ramp" }).click();
    await page.getByRole("button", { name: "Save photo" }).click();
    await expect(page.getByText("Photo saved on this device")).toBeVisible();
    await page.getByRole("button", { name: "Add photo of The Flynn" }).click();
  }
  await expect(page.getByText("This place already has 3 photos")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator(".place-card")).toBeVisible();
});

test("the label buttons can move to the left side", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Left side" }).check();
  await openCamera(page);
  const camera = page.getByRole("dialog");
  const whole = (await camera.boundingBox())!;
  expect((await camera.getByRole("button", { name: "Stairs" }).boundingBox())!.x).toBeLessThan(whole.x + whole.width / 4);
  await noViolations(page);
});

test("the camera fits narrow screens and large text", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => localStorage.setItem("place-compass:v1", JSON.stringify({ prefs: { text: "largest" } })));
  await openCamera(page);
  const take = page.getByRole("button", { name: "Take photo" });
  await take.scrollIntoViewIfNeeded();
  await take.click();
  await expect(page.getByRole("dialog", { name: "Check your photo" })).toBeVisible();
  await expect(page.locator(".review")).toBeVisible();
  expect(await page.locator(".review").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});
