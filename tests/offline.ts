import { readFileSync } from "node:fs";
import { test as base, type BrowserContext } from "@playwright/test";

/** Places around Burlington, as the public-map list had them. They stand in for the database, so tests need no network. */
export const ROWS = JSON.parse(readFileSync("tests/fixtures/places.json", "utf8")) as [string, string, string, string, string, number, number][];
const PLACES = ROWS.map(([id, name, type, icon, address, lon, lat]) => {
  const parts = address.split(", ");
  return { id, name, type, icon, address: parts.slice(0, -1).join(", "), town: parts.at(-1) ?? "", state: "VT", lon, lat };
});
const MAP = readFileSync("tests/fixtures/map.pmtiles");
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const EMPTY = { notes: null, checks: { answers: {}, dates: {}, capacity: null } };

export const DATABASE = "https://oznmqvhbyoneewfhnfnu.supabase.co/rest/v1/rpc/";
const ANSWERS: Record<string, (given: Record<string, never>) => object[]> = {
  community_places_in_view: () => [],
  get_place: ({ place_id }) => PLACES.filter((p) => p.id === place_id).map((p) => ({ ...p, ...EMPTY })),
  map_places_in_view: ({ west, south, east, north }) => PLACES.filter((p) => p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north).slice(0, 1000),
  search_places: ({ query, page, near_lon, near_lat }) => {
    const text = plain(query);
    const away = (p: (typeof PLACES)[number]) => Math.hypot((p.lon - near_lon) * 0.71, p.lat - near_lat);
    const found = PLACES.filter((p) => plain(`${p.name} ${p.type} ${p.address} ${p.town}`).includes(text))
      .sort((a, b) => Number(plain(b.name).includes(text)) - Number(plain(a.name).includes(text)) || away(a) - away(b));
    return found.slice(page * 40, page * 40 + 40).map((p) => ({ ...p, ...EMPTY, total: found.length }));
  },
};

async function offline(context: BrowserContext) {
  const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  // Tests say which places have facts from OpenStreetMap themselves.
  await context.route("**/openstreetmap/*.json", (route) => route.fulfill({ json: route.request().url().endsWith("/map.json") ? [] : {} }));
  await context.route("https://oznmqvhbyoneewfhnfnu.supabase.co/**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    if (request.url().startsWith(DATABASE)) return route.fulfill({ headers, json: ANSWERS[request.url().slice(DATABASE.length)](request.postDataJSON()) });
    const [first, last] = /bytes=(\d+)-(\d+)/.exec(request.headers().range)!.slice(1).map(Number);
    return route.fulfill({ status: 206, headers, body: MAP.subarray(first, last + 1) });
  });
}

export const test = base.extend<{ stored: void }>({
  stored: [async ({ context }, use) => { await offline(context); await use(); }, { auto: true }],
});
