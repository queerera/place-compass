import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { DATABASE, ROWS, test } from "./offline";

const HOST = new URL(DATABASE).origin;
const CODE = "24681357";
const [LISTED, LISTED_NAME] = ROWS.find((row) => row[3] === "cafe" && /^[A-Za-z ]{10,}$/.test(row[1]))!;

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Sent { name: string; given: any }

/** A stand-in for sign-in and for the functions only members can call. The real ones are checked by supabase/tests. */
async function members(context: BrowserContext) {
  const sent: Sent[] = [];
  const shared = new Map<string, any>();
  const refuse: { with?: string } = {};
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  const user = { id: "00000000-0000-0000-0000-00000000000a", email: "sam@example.com", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-12-30T00:00:00Z" };
  const activity = () => ({
    added: [...shared.keys()].filter((id) => id.startsWith("pc-")),
    checks: Object.fromEntries([...shared].map(([id, p]) => [id, { ...p.checks, notes: p.notes }])),
  });
  const functions: Record<string, (given: any) => unknown> = {
    join_place_compass: () => undefined,
    shared_places: () => [...shared.values()],
    my_activity: activity,
    report_place: () => undefined,
    remove_my_place: ({ place }) => { shared.delete(place); },
    delete_my_account: () => undefined,
    share_place: ({ place, answers, about }) => {
      const row = ROWS.find(([id]) => id === place);
      const parts = row?.[4].split(", ");
      const now = shared.get(place) ?? (row
        ? { id: place, name: row[1], type: row[2], icon: row[3], address: parts!.slice(0, -1).join(", "), town: parts!.at(-1), state: "VT", lon: row[5], lat: row[6] }
        : { id: place, town: "", state: "VT" });
      const checks = now.checks ?? { answers: {}, dates: {}, capacity: null };
      for (const [key, given] of Object.entries<any>(answers)) {
        if (key === "notes") now.notes = given?.note ?? null;
        else if (!given) { delete checks.answers[key]; delete checks.dates[key]; } else { if (given.answer) checks.answers[key] = given.answer; else checks.capacity = given.capacity; checks.dates[key] = given.on; }
      }
      if (about) Object.assign(now, { name: about.name, type: about.categories.join(", "), icon: about.icon, address: about.address, lon: about.lon, lat: about.lat, details: about });
      shared.set(place, { ...now, checks });
      return shared.get(place);
    },
  };
  await context.route(`${HOST}/auth/v1/**`, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/otp")) return route.fulfill({ headers, json: {} });
    if (path.endsWith("/verify") && request.postDataJSON().token !== CODE) return route.fulfill({ status: 403, headers: { ...headers, "x-supabase-api-version": "2024-01-01", "access-control-expose-headers": "*" }, json: { code: "otp_expired", message: "Token has expired or is invalid" } });
    if (path.endsWith("/verify")) return route.fulfill({ headers, json: { access_token: `e30.${Buffer.from(JSON.stringify({ sub: user.id, exp: 4102444800 })).toString("base64url")}.e30`, refresh_token: "r", token_type: "bearer", expires_in: 360000, user } });
    return route.fulfill({ status: 204, headers });
  });
  await context.route(new RegExp(`${DATABASE}(${Object.keys(functions).join("|")})$`), async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const name = request.url().slice(DATABASE.length);
    if (name !== "shared_places") {
      expect(request.headers().authorization).toMatch(/^Bearer e30/);
      if (refuse.with) return route.fulfill({ status: 400, headers, json: { code: "P0001", message: refuse.with } });
      sent.push({ name, given: request.postDataJSON() });
    }
    const answer = functions[name](request.postDataJSON());
    return answer === undefined ? route.fulfill({ status: 204, headers }) : route.fulfill({ headers, json: answer as object });
  });
  return { sent, shared, refuse };
}

const clean = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
};
async function signIn(page: Page, from = "/sign-in") {
  await page.goto(from);
  await page.getByLabel("Email address").fill("sam@example.com");
  await page.getByRole("checkbox", { name: /13 or older/ }).check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("Code from the email").fill(CODE);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}
const answer = async (page: Page, question: string, times = 1) => {
  const button = page.locator(".answer-button").filter({ hasText: question });
  await button.waitFor({ state: "attached" });
  await page.locator(".rainbow").evaluateAll((all: HTMLDetailsElement[]) => all.forEach((el) => { el.open = true; }));
  for (let i = 0; i < times; i++) await button.click();
};

test("signing in explains mistakes and passes the accessibility checks", async ({ page, context }) => {
  await members(context);
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Email address")).toBeFocused();
  await page.getByLabel("Email address").fill("sam@example.com");
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("checkbox", { name: /13 or older/ })).toBeFocused();
  await clean(page);
  await page.getByRole("checkbox", { name: /13 or older/ }).check();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
  await page.getByLabel("Code from the email").fill("1111 1111");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("That code didn’t work.")).toBeVisible();
  await clean(page);
  await page.getByLabel("Code from the email").fill("2468 1357");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto("/settings");
  await expect(page.getByText("sam@example.com")).toBeVisible();
  await clean(page);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("You’re not signed in.")).toBeVisible();
  await page.goto("/sign-in?next=//example.com");
  await signIn(page, "/sign-in?next=//example.com");
  await expect(page).toHaveURL(/localhost:\d+\/profile$/);
});

test("answers are shared once someone is signed in", async ({ page, context }) => {
  const { sent, shared, refuse } = await members(context);
  await page.clock.setFixedTime(new Date("2026-12-30T15:00:00Z"));
  await page.goto(`/add?place=${LISTED}`);
  await page.getByRole("link", { name: "Sign in to share" }).click();
  await page.waitForURL(/\/sign-in\?next=/);
  await signIn(page, page.url());
  await expect(page).toHaveURL(new RegExp(`/add\\?place=${LISTED}`));
  await answer(page, "Step-Free Entrance");
  await answer(page, "Has Restrooms");
  await page.getByRole("button", { name: "Share changes" }).click();
  await expect(page.getByText("is now shared with everyone")).toBeVisible();
  await clean(page);
  expect(sent.filter((s) => s.name === "share_place")).toEqual([{ name: "share_place", given: { place: LISTED, about: null, answers: {
    step_free_entrance: { answer: "yes", on: "2026-12-30" }, has_restrooms: { answer: "yes", on: "2026-12-30" } } } }]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("place-compass:v1")!).checks)).toEqual({});
  await page.getByRole("link", { name: `See ${LISTED_NAME}` }).click();
  await expect(page.getByText("2 of 56 questions answered")).toBeVisible();

  // Only what changed is sent, and an answer can be taken back.
  await page.getByRole("link", { name: "Update answers or photos" }).click();
  await answer(page, "Has Restrooms", 4);
  await page.getByRole("button", { name: "Share changes" }).click();
  await expect(page.getByText("is now shared with everyone")).toBeVisible();
  expect(sent.filter((s) => s.name === "share_place").at(-1)!.given.answers).toEqual({ has_restrooms: null });
  await page.goto("/profile");
  await expect(page.locator(".metrics div").filter({ hasText: "answer given" })).toContainText("1");
  await clean(page);

  // When sharing fails, the answers stay on the device and can be shared later.
  refuse.with = "too_many";
  await page.goto(`/add?place=${LISTED}`);
  await answer(page, "Has Restrooms", 2);
  await page.getByRole("button", { name: "Share changes" }).click();
  await expect(page.getByText(/isn’t shared yet\. You’ve shared a lot today/)).toBeVisible();
  refuse.with = undefined;
  await page.goto("/profile");
  await page.getByRole("button", { name: "Share 1 place" }).click();
  await expect(page.getByText("1 place is now shared")).toBeVisible();
  expect(shared.get(LISTED).checks.answers).toEqual({ step_free_entrance: "yes", has_restrooms: "no" });
});

test("what was added before signing in is shared only when asked", async ({ page, context }) => {
  const { sent } = await members(context);
  await page.addInitScript(() => {
    if (localStorage.getItem("place-compass:v1")) return;
    localStorage.setItem("place-compass:v1", JSON.stringify({
      saved: ["my-0a1b2c3d"], checks: { "my-0a1b2c3d": { answers: { step_free_entrance: "yes" }, dates: { step_free_entrance: "2026-12-29" }, notes: "Ring the bell" } },
      added: [{ id: "my-0a1b2c3d", name: "Test Cafe", description: "Made up", address: "1 Test St, Burlington, VT", lon: -73.2128, lat: 44.4778, categories: ["Cafe"], alignment: "queer_owned", social: {}, hours: {}, alwaysOpen: true }],
    }));
  });
  await page.goto("/profile");
  await expect(page.getByText("What you added about 1 place is only on this device. Sign in")).toBeVisible();
  await signIn(page);
  await expect(page.getByRole("button", { name: "Share 1 place" })).toBeVisible();
  await clean(page);
  expect(sent.some((s) => s.name === "share_place")).toBe(false);
  await page.getByRole("button", { name: "Share 1 place" }).click();
  await expect(page.getByText("1 place is now shared")).toBeVisible();
  const { given } = sent.find((s) => s.name === "share_place")!;
  expect(given).toMatchObject({ place: "pc-0a1b2c3d", about: { name: "Test Cafe", icon: "cafe" }, answers: { notes: { note: "Ring the bell", on: "2026-12-29" } } });
  expect(given.about).not.toHaveProperty("alignment");
  await page.goto("/saved");
  await page.getByRole("link", { name: "Test Cafe" }).click();
  await expect(page).toHaveURL(/\/places\/pc-0a1b2c3d$/);
  await expect(page.getByText("1 Test St, Burlington, VT", { exact: true })).toBeVisible();
  await expect(page.getByText("Open now")).toBeVisible();
  await clean(page);
  // The person who added it can change and remove it.
  await page.getByRole("link", { name: "Update answers or photos" }).click();
  await expect(page.getByLabel("Name (required)")).toHaveValue("Test Cafe");
  await page.goBack();
  await page.getByRole("button", { name: "Remove this place" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(sent.some((s) => s.name === "remove_my_place")).toBe(true);
});

test("a closed or wrong place can be reported", async ({ page, context }) => {
  const { sent } = await members(context);
  await page.goto(`/places/${LISTED}`);
  await page.getByRole("button", { name: "Report closed or wrong" }).click();
  await expect(page.getByRole("heading", { name: "Report closed or wrong" })).toBeFocused();
  await clean(page);
  await page.locator(".panel").getByRole("link", { name: "Sign in" }).click();
  await page.waitForURL(/\/sign-in\?next=/);
  await signIn(page, page.url());
  await expect(page).toHaveURL(new RegExp(`/places/${LISTED}`));
  await page.getByRole("button", { name: "Report closed or wrong" }).click();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("radio", { name: "It has closed for good" })).toBeFocused();
  await page.getByRole("radio", { name: "Something else" }).check();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByLabel("Tell us more (required)")).toBeFocused();
  await clean(page);
  await page.getByRole("radio", { name: "It has closed for good" }).check();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByRole("heading", { name: "Thank you" })).toBeFocused();
  expect(sent.at(-1)).toEqual({ name: "report_place", given: { place: LISTED, reason: "closed", details: null } });
});

test("an account can be deleted", async ({ page, context }) => {
  const { sent } = await members(context);
  await signIn(page, "/sign-in?next=/settings");
  await page.getByRole("button", { name: "Delete account" }).click();
  await clean(page);
  await page.getByRole("button", { name: "Delete my account" }).click();
  await expect(page.getByText("You’re not signed in.")).toBeVisible();
  await expect(page.getByText("Your account was deleted.")).toBeVisible();
  expect(sent.at(-1)!.name).toBe("delete_my_account");
});
