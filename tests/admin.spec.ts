import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { DATABASE, ROWS, test } from "./offline";

const HOST = new URL(DATABASE).origin;
const PHOTO = readFileSync("tests/door.png");
const ME = "00000000-0000-0000-0000-00000000000a";
const SOMEONE = "b0b0b000-0000-4000-8000-000000000001";
const [first, second] = ROWS.filter((row) => row[3] === "cafe" && /^[A-Za-z ]{6,}$/.test(row[1]));
const line = (row: (typeof ROWS)[number]) => ({ id: row[0], name: row[1], address: row[4] });
const AT = "2026-12-30T15:00:00Z";
const by = { id: SOMEONE, name: "Member B0B0B0" };
const token = (level: string) => `e30.${Buffer.from(JSON.stringify({ sub: ME, exp: 4102444800, aal: level })).toString("base64url")}.e30`;

/* eslint-disable @typescript-eslint/no-explicit-any */
/** A stand-in for the admin side of the database. What it may do and refuse is checked by supabase/tests/admin.sql. */
async function team(context: BrowserContext, { role = "admin" as "admin" | "leader" | null, step = false } = {}) {
  const sent: { name: string; given: any }[] = [];
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  const factors: any[] = [];
  const user = () => ({ id: ME, email: "sam@example.com", aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: AT, factors });
  const session = (level: string) => ({ access_token: token(level), refresh_token: "r", token_type: "bearer", expires_in: 360000, expires_at: 4102444800, user: user() });
  const state = { second: step, reports: 2, note: true, photo: true, undone: false };
  const member = { id: SOMEONE, name: by.name, joined_at: AT, blocked: false, trusted: false, role: null, area: null, answers: 3, hidden: 0, places: 1, reports: 1 };
  const given = [
    { id: 11, question: "step_free_entrance", answer: "yes", capacity: null, note: null, on: "2026-12-29", at: AT, held: false, hidden: false, imported: false, by },
    { id: 12, question: "notes", answer: null, capacity: null, note: "Ring the bell for the ramp.", on: "2026-12-29", at: AT, held: true, hidden: false, imported: false, by },
  ];
  const log = () => [{ id: 5, at: AT, action: "hid_answer", reason: "Not about this place", undone: state.undone, can_undo: !state.undone, actor: "Member 000000", place: line(first), member: by }];
  const reports = () => [
    { id: 1, place: line(first), reason: "harmful", details: "It names someone.", at: AT, proposal: null, photo: { id: "f0000000-0000-4000-8000-000000000001", alt: "Front door", credit: "", hidden: false }, handled_at: null, outcome: null, note: null, by, handled_by: null },
    { id: 2, place: line(second), reason: "wrong_details", details: null, at: AT, proposal: { name: "Better Name" }, handled_at: null, outcome: null, note: null, by, handled_by: null },
  ].slice(2 - state.reports);
  const functions: Record<string, (given: any) => unknown> = {
    join_place_compass: () => null,
    my_activity: () => ({ added: [], checks: {}, waiting: [], waiting_notes: [], role }),
    my_points: () => ({ points: 45, waiting: 10, confirmed: 3, asked: null, leads: null }),
    ask_to_lead: () => null,
    admin_me: () => role && { role, area: role === "leader" ? "Burlington" : null, ends_on: null, second_step: state.second },
    admin_home: () => ({ role, area: role === "leader" ? "Burlington" : null, ends_on: role === "leader" ? "2027-12-31" : null, urgent: role === "admin" ? 1 : 0, reports: state.reports, notes: 1, places: 1, requests: 1, conflicts: 50, old: 0 }),
    admin_reports: ({ done }) => (done ? [] : reports()),
    admin_close_report: () => { state.reports--; return null; },
    admin_place: ({ place }) => {
      const row = ROWS.find((r) => r[0] === place)!;
      return { id: place, name: row[1], type: row[2], icon: row[3], address: row[4], town: "Burlington", state: "VT", lon: row[5], lat: row[6], description: null, website: null, held: false, hidden: false, gone_on: null, merged_into: null, original: null, notes: null, added_by: null,
        checks: { answers: { step_free_entrance: "yes" }, dates: { step_free_entrance: "2026-12-29" }, verified: {}, capacity: null }, given, history: [{ ...given[0], id: undefined, answer: "no" }], reports: [], log: role === "admin" ? log() : null };
    },
    admin_places: () => [{ ...line(second), at: AT }],
    admin_correct_place: () => (role === "admin" ? "done" : "suggested"),
    admin_close_place: () => null, admin_hide_place: () => null, admin_merge_place: () => null, admin_hide_answer: () => null, admin_verify: () => null,
    admin_waiting: () => ({ notes: state.note ? [{ id: 12, place: line(first), note: given[1].note, on: "2026-12-29", at: AT, by: role === "admin" ? by : null }] : [], places: [{ ...line(second), id: "pc-12345678", type: "Cafe", description: "A new café.", website: null, lon: -73.2, lat: 44.4, at: AT, note: null, by }] }),
    admin_approve_note: () => { state.note = false; return null; },
    admin_approve_place: () => null,
    admin_review: ({ kind }) => (kind === "conflicts" ? [{ place: line(first), question: "step_free_entrance", answer: "yes", capacity: null, on: "2026-12-29", verified_on: null, given: [given[0], { ...given[0], id: 13, answer: "no" }].map(({ question: _, ...g }) => g) }] : []),
    admin_members: () => [member],
    admin_member: () => ({ ...member, shared: [{ place: line(first), at: AT, answers: 2, hidden: 0 }], log: [] }),
    admin_trail: () => ({ name: "Deleted account B0B0B0", shared: [{ place: line(first), at: AT, answers: 2, hidden: 0 }] }),
    admin_find_email: ({ email }) => (email === "pat@example.com" ? member : null),
    admin_see_email: () => "pat@example.com",
    admin_block: () => null, admin_undo_work: () => 2, admin_erase_member: () => ["f0000000-0000-4000-8000-000000000001"],
    admin_activity: log,
    admin_undo: () => { state.undone = true; return null; },
    admin_team: () => ({ staff: [{ id: ME, name: "Member 000000", role: "admin", area: null, lon: null, lat: null, km: null, since: AT, ends_on: null }], requests: [{ id: 3, member: SOMEONE, name: by.name, area: "Burlington", about: "I live here.", lon: -73.21, lat: 44.48, at: AT, points: 240, waiting: 0, confirmed: 22 }], ready: [] }),
    admin_set_role: () => null, admin_decline_leader: () => null,
    admin_photos: ({ kind }) => (kind !== "hidden" && state.photo ? [{ id: "f0000000-0000-4000-8000-000000000001", place: line(first), alt: "Front door", credit: "Pat", at: AT, by, hidden: false }] : []),
    admin_hide_photo: () => { state.photo = false; return null; },
    admin_describe_photo: () => null, photo_arrived: () => null, report_photo: () => null,
    admin_exchange: () => ({ matches: 4, log: [] }),
    admin_exchange_match: ({ given: list }) => list.map((g: any, i: number) => ({ ref: g.ref, known: i === 0, place: i < 2 ? line(ROWS[i]) : null, meters: i < 2 ? 12 : null })),
    admin_exchange_import: ({ given: list }) => ({ places: list.length, answers: 2 }),
    admin_exchange_export: () => [{ ref: "q1", answers: {} }],
  };
  await context.route(`${HOST}/storage/v1/**`, (route) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: { ...headers, "access-control-allow-methods": "*" } })
    : route.request().method() === "GET" ? route.fulfill({ headers, contentType: "image/png", body: PHOTO })
    : (sent.push({ name: `${route.request().method()} file`, given: route.request().url().split("/").pop() }), route.fulfill({ headers, json: {} })));
  await context.route(`${HOST}/auth/v1/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: { ...headers, "access-control-allow-methods": "*" } });
    if (path.endsWith("/user")) return route.fulfill({ headers, json: user() });
    if (path.endsWith("/factors")) {
      factors.push({ id: "factor", factor_type: "totp", status: "unverified", friendly_name: "Authenticator app", created_at: AT, updated_at: AT });
      return route.fulfill({ headers, json: { id: "factor", type: "totp", friendly_name: "Authenticator app", totp: { qr_code: "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><path d='M0 0h5v5H0z'/></svg>", secret: "ABCDEFGH23456789", uri: "otpauth://totp/x" } } });
    }
    if (path.endsWith("/challenge")) return route.fulfill({ headers, json: { id: "challenge", type: "totp", expires_at: 4102444800 } });
    if (path.endsWith("/factors/factor/verify")) {
      if (request.postDataJSON().code !== "123456") return route.fulfill({ status: 422, headers: { ...headers, "x-supabase-api-version": "2024-01-01", "access-control-expose-headers": "*" }, json: { code: "mfa_verification_failed", message: "Invalid TOTP code entered" } });
      factors[0].status = "verified";
      state.second = false;
      return route.fulfill({ headers, json: session("aal2") });
    }
    return route.fulfill({ status: 204, headers });
  });
  await context.route(new RegExp(`${DATABASE}(${Object.keys(functions).join("|")})$`), async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const name = request.url().slice(DATABASE.length);
    expect(request.headers().authorization).toMatch(/^Bearer e30/);
    sent.push({ name, given: request.postDataJSON() });
    return route.fulfill({ headers, json: (functions[name](request.postDataJSON()) ?? null) as any });
  });
  await context.addInitScript((kept) => { if (!localStorage.getItem("place-compass:session")) localStorage.setItem("place-compass:session", kept); }, JSON.stringify(session(step ? "aal1" : "aal2")));
  const last = (name: string) => sent.filter((s) => s.name === name).at(-1)?.given;
  return { sent, last };
}

const clean = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "nothing sticks out sideways").toBeLessThanOrEqual(0);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${test.info().project.name}-${Date.now()}.png`, fullPage: true });
};
const said = (page: Page) => page.locator(".said");

test("people who aren’t on the team are turned away", async ({ page, context, browser }) => {
  await team(context, { role: null });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "This part is for the team" })).toBeVisible();
  await clean(page);
  const out = await browser.newPage();
  await out.goto("/admin");
  await expect(out.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=/admin");
  await out.close();
});

test("an admin sets up the second step", async ({ page, context }) => {
  await team(context, { step: true });
  await page.goto("/admin");
  await page.getByRole("button", { name: "Set up my authenticator app" }).click();
  await expect(page.getByText("ABCD EFGH 2345 6789")).toBeVisible();
  await clean(page);
  await page.getByLabel("6 numbers from your authenticator app").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("That code didn’t work.")).toBeVisible();
  await page.getByLabel("6 numbers from your authenticator app").fill("123 456");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Admin", exact: true })).toBeVisible();
  await expect(page.getByText("1 report is about something harmful or private.")).toBeVisible();
  await expect(page.getByRole("link", { name: "50+ answers people disagree on" })).toBeVisible();
  await clean(page);
});

test("reports are closed, and a suggested correction is used", async ({ page, context }) => {
  const { sent, last } = await team(context);
  await page.goto("/admin?view=reports");
  const item = page.locator(".item").first();
  await item.getByRole("button", { name: "Close the report" }).click();
  await expect(item.getByRole("heading", { name: "Close the report" })).toBeFocused();
  await item.getByRole("button", { name: "Close it" }).click();
  await expect(item.getByText("Choose what you found.")).toBeVisible();
  await clean(page);
  await item.getByRole("radio", { name: "Fixed it" }).check();
  await item.getByRole("button", { name: "Close it" }).click();
  await expect(said(page)).toBeFocused();
  await expect(said(page)).toContainText("Report closed");
  expect(last("admin_close_report")).toEqual({ report: 1, outcome: "fixed", note: null });
  await page.getByRole("button", { name: "Use this correction" }).click();
  await page.getByRole("button", { name: "Use it" }).click();
  await expect(page.getByText("No open reports.")).toBeVisible();
  expect(last("admin_correct_place")).toMatchObject({ place: second[0], change: { name: "Better Name" } });
  expect(sent.filter((s) => s.name === "admin_close_report")).toHaveLength(2);
});

test("a place is corrected, closed, merged, hidden and verified", async ({ page, context }) => {
  const { last } = await team(context);
  await page.goto("/admin?view=places");
  await page.getByLabel("Find a place to check or fix").fill(first[1]);
  await page.getByRole("link", { name: first[1], exact: true }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: first[1] })).toBeVisible();
  await page.getByRole("button", { name: "Correct the details" }).click();
  await page.getByRole("button", { name: "Save the correction" }).click();
  await expect(page.getByText("Nothing is different yet.")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("New Name");
  await clean(page);
  await page.getByRole("button", { name: "Save the correction" }).click();
  await expect(said(page)).toHaveText("Corrected for everyone.");
  expect(last("admin_correct_place")).toEqual({ place: first[0], change: { name: "New Name" }, reason: null });

  await page.getByRole("button", { name: "Mark it closed" }).click();
  await page.getByLabel("Closed since").fill("2026-12-01");
  await page.getByRole("button", { name: "Mark it closed" }).click();
  await expect(said(page)).toContainText("Marked closed");
  expect(last("admin_close_place")).toEqual({ place: first[0], closed_on: "2026-12-01", reason: null });

  await page.getByRole("button", { name: "Merge a repeated place" }).click();
  await page.getByLabel("Which place should stay?").fill(second[1]);
  await page.getByRole("button", { name: second[1] }).first().click();
  await page.getByRole("button", { name: "Merge them" }).click();
  await expect(said(page)).toContainText("Merged");
  expect(last("admin_merge_place")).toMatchObject({ place: first[0], into_place: second[0] });

  await page.getByRole("button", { name: "Hide this place" }).click();
  await page.getByRole("button", { name: "Hide it", exact: true }).click();
  await expect(page.getByText("Say why first.")).toBeVisible();
  await page.getByLabel("Why?").fill("A private home");
  await page.getByRole("button", { name: "Hide it", exact: true }).click();
  await expect(said(page)).toContainText("Hidden");
  expect(last("admin_hide_place")).toEqual({ place: first[0], reason: "A private home" });

  await page.locator(".fold summary").first().click();
  await page.locator(".fold li", { hasText: "Step-Free Entrance" }).getByRole("button", { name: "Verify" }).click();
  await page.getByRole("radio", { name: "No" }).check();
  await page.getByRole("button", { name: "Verify it" }).click();
  await expect(said(page)).toHaveText("Verified.");
  expect(last("admin_verify")).toEqual({ place: first[0], question: "step_free_entrance", answer: "no" });
});

test("notes, places, disagreements and photos are looked after", async ({ page, context }) => {
  const { last } = await team(context);
  await page.goto("/admin?view=review");
  await expect(page.getByText("“Ring the bell for the ramp.”")).toBeVisible();
  await clean(page);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("No notes to review.")).toBeVisible();
  expect(last("admin_approve_note")).toEqual({ answer: 12 });
  await page.getByRole("button", { name: "New places" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(said(page)).toContainText("Everyone can see the place now");
  await page.getByRole("button", { name: "Disagreements" }).click();
  await expect(page.getByRole("button", { name: "Hide this answer" })).toHaveCount(2);
  await clean(page);
  await page.goto("/admin?view=photos");
  await expect(page.getByRole("img", { name: "Front door" })).toBeVisible();
  await page.getByRole("button", { name: "Change the description" }).click();
  await page.getByLabel("Description", { exact: true }).fill("Front door with one step");
  await clean(page);
  await page.getByRole("button", { name: "Save it" }).click();
  await expect(said(page)).toContainText("Description changed");
  expect(last("admin_describe_photo")).toMatchObject({ alt: "Front door with one step" });
  await page.goto("/admin?view=reports");
  await expect(page.getByText("Photo shows a person")).toHaveCount(0);
  await expect(page.getByText("Photo is offensive or harmful")).toBeVisible();
  await expect(page.getByRole("img", { name: "Front door" })).toBeVisible();
  await page.getByRole("button", { name: "Hide this photo" }).click();
  await page.getByLabel(/Reason|Why/).fill("It shows a face");
  await clean(page);
  await page.getByRole("button", { name: "Hide it" }).click();
  await expect(said(page)).toContainText("Hidden");
  expect(last("admin_hide_photo")).toMatchObject({ reason: "It shows a face" });
});

test("members are found, blocked, hidden and erased", async ({ page, context }) => {
  const { sent, last } = await team(context);
  await page.goto("/admin?view=members");
  await page.getByLabel("Find someone by email").fill("pat@example.com");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await clean(page);
  await page.getByRole("link", { name: by.name }).first().click();
  await page.getByRole("button", { name: "Block", exact: true }).click();
  await page.getByLabel("Why?").fill("Keeps making things up");
  await page.getByRole("button", { name: "Block them" }).click();
  await expect(said(page)).toContainText("Blocked");
  expect(last("admin_block")).toEqual({ member: SOMEONE, blocked: true, reason: "Keeps making things up" });
  await page.getByRole("button", { name: "Hide everything they shared" }).click();
  await page.getByLabel("Why?").fill("Made up");
  await page.getByRole("button", { name: "Hide it all" }).click();
  await expect(said(page)).toContainText("Hidden: 2 answers and notes");
  await page.getByRole("button", { name: "See their email" }).click();
  await page.getByLabel("Why?").fill("To answer them");
  await page.getByRole("button", { name: "Show it" }).click();
  await expect(page.getByText("pat@example.com")).toBeVisible();
  await page.getByRole("button", { name: "Erase the account" }).click();
  await page.getByLabel("Why?").fill("They asked");
  await page.getByRole("button", { name: "Erase for good" }).click();
  await expect(page.getByText("to confirm.")).toBeVisible();
  expect(sent.some((s) => s.name === "admin_erase_member")).toBe(false);
  await clean(page);
  await page.getByLabel("to confirm").fill("member b0b0b0");
  await page.getByRole("button", { name: "Erase for good" }).click();
  await expect(page.getByRole("heading", { name: "Account erased" })).toBeVisible();
  expect(last("DELETE file")).toBe("f0000000-0000-4000-8000-000000000001.jpg");
});

test("local leaders are accepted, and the log can undo", async ({ page, context }) => {
  const { last } = await team(context);
  await page.goto("/admin?view=team");
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator(".map-box canvas")).toBeVisible();
  await clean(page);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(said(page)).toHaveText("Saved.");
  expect(last("admin_set_role")).toMatchObject({ member: SOMEONE, role: "leader", area: "Burlington", lon: -73.21, lat: 44.48, km: 15 });
  await page.getByRole("link", { name: "Activity log" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await clean(page);
  await page.getByRole("button", { name: "Undo it" }).click();
  await expect(page.locator(".pill", { hasText: "Undone" })).toBeVisible();
  expect(last("admin_undo")).toEqual({ entry: 5, reason: null });
});

test("answers come in from a Queer Era file, and go out", async ({ page, context }) => {
  const { last } = await team(context);
  await page.goto("/admin?view=exchange");
  const place = (id: string, more: object) => ({ id, name: `Place ${id}`, latitude: 44.48, longitude: -73.21, accessibility_flags: { step_free_entrance: "yes", onsite_housing: "yes", has_restrooms: "not_set", venue_capacity: "40" }, accessibility_updated_on: "2026-11-02", ...more });
  const list = [place("q1", {}), place("q2", {}), place("q3", {}), place("q4", { accessibility_updated_on: null }), place("q5", { accessibility_flags: {} }), place("q6", { latitude: 40 })];
  await page.getByLabel("Choose the file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("not json") });
  await expect(said(page)).toContainText("couldn’t be read");
  await page.getByLabel("Choose the file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(list)) });
  await expect(said(page)).toHaveText("2 places found on both sides.");
  await expect(page.getByText("Left out: 1 place not found here, 1 without answers, 1 without a date, 1 outside New England.")).toBeVisible();
  await clean(page);
  await page.getByRole("button", { name: "Bring in 1 place" }).click();
  await expect(said(page)).toContainText("Saved");
  expect(last("admin_exchange_import")).toEqual({ given: [{ ref: "q1", place: ROWS[0][0], answers: { step_free_entrance: { answer: "yes", on: "2026-11-02" }, venue_capacity: { capacity: 40, on: "2026-11-02" } } }] });
  const file = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save the file" }).click();
  expect((await file).suggestedFilename()).toMatch(/^place-compass-answers-.*\.json$/);
});

test("a local leader sees only their part", async ({ page, context }) => {
  const { sent } = await team(context, { role: "leader" });
  await page.goto("/admin");
  await expect(page.getByText("You are the local leader for Burlington, until December 31, 2027.")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link")).toHaveText(["Overview", "Reports", "Review", "Places"]);
  await clean(page);
  await page.goto("/admin?view=members");
  await expect(page.getByRole("heading", { name: "Admin", exact: true })).toBeVisible();
  expect(sent.some((s) => s.name === "admin_members")).toBe(false);
  await page.goto(`/admin?view=place&id=${first[0]}`);
  await expect(page.getByRole("button", { name: "Suggest a correction" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide this place" })).toHaveCount(0);
});

const shared = { id: first[0], name: first[1], type: "Cafe", icon: "cafe", address: first[4], town: "", state: "VT", lon: first[5], lat: first[6], notes: null, gone_on: null, waiting: false, photos: [{ id: "f0000000-0000-4000-8000-000000000002", alt: "Ramp on the left", credit: "Pat" }],
  checks: { answers: { step_free_entrance: "yes", has_restrooms: "no" }, dates: { step_free_entrance: "2026-12-29", has_restrooms: "2026-11-02" }, capacity: null, verified: { step_free_entrance: "2026-12-30" }, imported: ["has_restrooms"] } };

test("everyone sees verified answers, shared photos and where a place went", async ({ page, context }) => {
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await context.route(`${DATABASE}shared_places`, (route) => route.fulfill({ status: route.request().method() === "OPTIONS" ? 204 : 200, headers, json: [shared] }));
  await context.route(`${DATABASE}merged_into`, (route) => route.fulfill({ status: route.request().method() === "OPTIONS" ? 204 : 200, headers, json: first[0] }));
  await context.route(`${HOST}/storage/v1/object/authenticated/**`, (route) => route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers }) : route.fulfill({ headers, contentType: "image/png", body: PHOTO }));
  await page.goto(`/places/${first[0]}`);
  await expect(page.getByRole("img", { name: "Ramp on the left" })).toBeVisible();
  await expect(page.locator(".answer-row", { hasText: "Step-Free Entrance" }).locator(".verified")).toBeVisible();
  await expect(page.locator(".answer-row", { hasText: "Has Restrooms" })).toContainText("From another list, not checked here");
  await page.getByRole("button", { name: "Report this photo" }).click();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await clean(page);
  await page.goto("/places/pc-aaaaaaaa");
  await page.getByRole("link", { name: "Open the page that stayed" }).click();
  await expect(page.getByRole("heading", { level: 1, name: first[1] })).toBeVisible();
});

test("photos are shared only with a tick, and asking to be a leader works", async ({ page, context }) => {
  const { sent, last } = await team(context, { role: null });
  const open = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await context.route(`${DATABASE}share_place`, (route) => route.fulfill({ headers: open, json: null }));
  await context.route(`${DATABASE}add_photo`, (route) => route.fulfill({ headers: open, json: "f0000000-0000-4000-8000-000000000003" }));
  await page.goto(`/add?place=${first[0]}`);
  await page.getByLabel("Add photos").setInputFiles("tests/door.png");
  await page.getByLabel("Describe photo 1").fill("The front door");
  await expect(page.getByRole("checkbox", { name: "Share this photo with everyone" })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Share this photo with everyone" }).check();
  await page.getByRole("checkbox", { name: /This is accurate/ }).check();
  await clean(page);
  await page.getByRole("button", { name: "Share changes" }).click();
  await expect(page.getByText("Your photo is shared with everyone.")).toBeVisible();
  expect(last("photo_arrived")).toEqual({ photo: "f0000000-0000-4000-8000-000000000003" });
  expect(last("POST file")).toBe("f0000000-0000-4000-8000-000000000003.jpg");
  await page.goto(`/places/${first[0]}`);
  await expect(page.getByText("Others can’t see this photo.")).toBeVisible();
  const other = { ...shared, photos: [{ id: "f0000000-0000-4000-8000-000000000002", alt: "Ramp on the left", credit: "Pat" }, { id: "f0000000-0000-4000-8000-000000000003", alt: "The front door", credit: "" }] };
  await context.route(`${DATABASE}shared_places`, (route) => route.fulfill({ headers: open, json: [other] }));
  await page.reload();
  await page.getByRole("button", { name: "Show photo 2: The front door" }).click();
  await expect(page.getByRole("button", { name: "Report this photo" })).toHaveCount(0);
  await page.getByRole("button", { name: "Show photo 1: Ramp on the left" }).click();
  await page.getByRole("button", { name: "Report this photo" }).click();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByLabel("It shows a person, or something private")).toBeFocused();
  await page.getByLabel("It shows a person, or something private").check();
  await clean(page);
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Your report about this photo was sent")).toBeVisible();
  expect(last("report_photo")).toEqual({ photo: "f0000000-0000-4000-8000-000000000002", reason: "private", details: null });

  await page.goto("/leaders");
  await expect(page.getByText("45 of 200 points")).toBeVisible();
  await page.getByLabel("Town or area").fill("Burlington");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Move the map to the middle of the area.")).toBeVisible();
  await clean(page);
  await expect(page.locator(".map-box canvas")).toBeVisible();
  await page.locator(".map-box canvas").click({ position: { x: 60, y: 60 } });
  await expect(page.getByText("Location chosen.")).toBeVisible();
  await page.getByLabel("How do you know the area?").fill("I live here.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect.poll(() => sent.some((s) => s.name === "ask_to_lead")).toBe(true);
  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Your points" })).toBeVisible();
  await clean(page);
});
