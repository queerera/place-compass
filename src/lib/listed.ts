"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { parseOwn, record } from "./parse";
import { LISTED_ID, SHARED_ID, type Place, type PlaceIcon, type SharedPhoto } from "./places";
import type { Answers } from "./questions";

/**
 * Places from public maps, and what people have shared about them, come from the
 * Place Compass database. This key only lets a browser read them. Writing also
 * needs someone who is signed in: see account.ts.
 */
export const SUPABASE = "https://oznmqvhbyoneewfhnfnu.supabase.co";
const DATABASE = `${SUPABASE}/rest/v1/rpc`;
export const KEY = "sb_publishable_hIV-uChS-Jn-_2Wys7pgAw_V7KZ1xQC";
/** The most places the database gives for one area. */
const MOST = 1000;
export const NEW_ENGLAND = { west: -73.8, south: 40.9, east: -66.85, north: 47.55 };

export type Status = "loading" | "ready" | "failed";
export interface Spot { lon: number; lat: number; zoom: number }
export interface Bounds { west: number; south: number; east: number; north: number }

export interface Row {
  id: string; name: string; type: string; icon: PlaceIcon; address: string | null; town: string | null; state: string | null; lon: number; lat: number;
  notes?: string | null;
  /** The rest of the form, for a place that a member added. */
  details?: object | null;
  checks?: { answers?: Answers; dates?: Place["dates"]; capacity?: number | null; verified?: Place["verified"]; imported?: string[] } | null;
  total?: number;
  gone_on?: string | null;
  photos?: SharedPhoto[];
  waiting?: boolean;
}

const seen = new Map<string, Place>();
/** A place this visit has already loaded. */
export const findListed = (id: string) => seen.get(id);

function toPlace(row: Row): Place {
  const place: Place = {
    id: row.id, name: row.name, type: row.type, icon: row.icon, lon: row.lon, lat: row.lat, listed: LISTED_ID.test(row.id),
    address: [row.address, row.town].filter(Boolean).join(", "), state: row.state ?? undefined,
    answers: row.checks?.answers ?? {}, dates: row.checks?.dates ?? {}, capacity: row.checks?.capacity ?? undefined, notes: row.notes ?? undefined,
    verified: row.checks?.verified, imported: row.checks?.imported, photos: row.photos ?? seen.get(row.id)?.photos, goneOn: row.gone_on ?? undefined, waiting: row.waiting || undefined,
  };
  // Search results leave out the rest of the form, so what was loaded before stays.
  if (SHARED_ID.test(row.id)) place.own = row.details ? parseOwn({ ...record(row.details), ...row }) : seen.get(row.id)?.own;
  seen.set(place.id, place);
  return place;
}

async function ask(name: string, given: object, signal?: AbortSignal): Promise<Row[]> {
  const answer = await fetch(`${DATABASE}/${name}`, {
    method: "POST", signal, referrerPolicy: "no-referrer",
    headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(given),
  });
  if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  return answer.json();
}

/* Squares of the map, numbered like map tiles. Asking by square means moving back costs nothing. */

const column = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const row = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;
const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

const squares = new Map<string, Promise<Place[]>>();

function loadSquare(key: string): Promise<Place[]> {
  const known = squares.get(key);
  if (known) return known;
  const [z, x, y] = key.split("/").map(Number);
  const loading = (async () => {
    const rows = await ask("map_places_in_view", { west: lonOf(x, z), south: latOf(y + 1, z), east: lonOf(x + 1, z), north: latOf(y, z) });
    // A full answer may be cut short, so ask for the four quarters instead.
    if (rows.length >= MOST && z < 20) {
      const quarters = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([right, down]) => loadSquare(`${z + 1}/${2 * x + right}/${2 * y + down}`));
      return [...new Map((await Promise.all(quarters)).flat().map((p) => [p.id, p])).values()];
    }
    return rows.map(toPlace);
  })();
  squares.set(key, loading);
  loading.catch(() => squares.delete(key)); // Try again next time.
  return loading;
}

function useSquares(keys: string): { places: Place[]; status: Status } {
  const [state, setState] = useState<{ keys: string; places: Place[]; status: Status }>({ keys: "", places: [], status: "ready" });
  useEffect(() => {
    if (!keys) return;
    let gone = false;
    Promise.allSettled(keys.split(" ").map(loadSquare)).then((results) => {
      if (gone) return;
      const places = [...new Map(results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).map((p) => [p.id, p])).values()];
      setState({ keys, places, status: results.some((r) => r.status === "rejected") ? "failed" : "ready" });
    });
    return () => { gone = true; };
  }, [keys]);
  // Until the new squares arrive, the last ones stay, so pins don't blink.
  return useMemo(() => (keys ? { places: state.places, status: state.keys === keys ? state.status : "loading" } : { places: [], status: "ready" }), [keys, state]);
}

/** About a kilometer wide in New England, so a request never says exactly where someone looks. */
const SQUARE = 15;

/** Every place in part of the map. Leave the area out when the map is too far away to show them all. */
export function usePlacesIn(area: Bounds | undefined) {
  const keys: string[] = [];
  if (area) {
    for (let x = Math.floor(column(area.west, SQUARE)); x <= Math.floor(column(area.east, SQUARE)); x++) {
      for (let y = Math.floor(row(area.north, SQUARE)); y <= Math.floor(row(area.south, SQUARE)); y++) keys.push(`${SQUARE}/${x}/${y}`);
    }
  }
  return useSquares(keys.join(" "));
}

/** Out in the country the squares get bigger until there is a list worth reading. */
const WIDER = [15, 13, 11];
const ENOUGH = 20;

/** Places around a spot, for lists. */
export function useNearby({ lon, lat }: Spot) {
  const around = (z: number) => {
    const [x, y] = [Math.floor(column(lon, z) - 0.5), Math.floor(row(lat, z) - 0.5)];
    return [`${z}/${x}/${y}`, `${z}/${x + 1}/${y}`, `${z}/${x}/${y + 1}`, `${z}/${x + 1}/${y + 1}`].join(" ");
  };
  const here = around(WIDER[0]);
  const [wide, setWide] = useState({ here, step: 0 });
  const step = wide.here === here ? wide.step : 0;
  const found = useSquares(around(WIDER[step]));
  const more = found.status === "ready" && found.places.length < ENOUGH && step < WIDER.length - 1;
  useEffect(() => { if (more) setWide({ here, step: step + 1 }); }, [more, here, step]);
  return more ? { ...found, status: "loading" as const } : found;
}

/** How far a place is from a spot, in meters. */
export const metersFrom = (spot: { lon: number; lat: number }, place: Place) =>
  Math.hypot((place.lon - spot.lon) * 111200 * Math.cos((spot.lat * Math.PI) / 180), (place.lat - spot.lat) * 111200);

/* Where the map was last, so other pages and coming back to the map start there. Not stored. */

export const START: Spot = { lon: -73.2128, lat: 44.4778, zoom: 16.2 };
let spot = START;
export const lastSpot = () => spot;
export const setLastSpot = (next: Spot) => { spot = next; };

/** Search all of New England. Names come first, and then the nearest places. */
export function useSearch(text: string, near: { lon: number; lat: number }) {
  const query = text.trim().length >= 2 ? text.trim() : "";
  const [found, setFound] = useState<{ query: string; places: Place[]; total: number; page: number; status: Status }>({ query: "", places: [], total: 0, page: 0, status: "ready" });
  const [page, setPage] = useState({ query, wanted: 0 });
  const wanted = page.query === query ? page.wanted : 0;
  const from = useRef(near);
  useEffect(() => { from.current = near; });
  useEffect(() => {
    if (!query) return;
    const stop = new AbortController();
    // Wait until the typing pauses. The spot is rounded to about a kilometer.
    const wait = setTimeout(async () => {
      try {
        const { lon, lat } = from.current;
        const rows = await ask("search_places", { query, page: wanted, near_lon: Math.round(lon * 100) / 100, near_lat: Math.round(lat * 100) / 100 }, stop.signal);
        const places = rows.map(toPlace);
        setFound((now) => ({
          query, page: wanted, status: "ready",
          places: wanted && now.query === query ? [...new Map([...now.places, ...places].map((p) => [p.id, p])).values()] : places,
          total: rows[0]?.total ?? (wanted && now.query === query ? now.places.length : 0),
        }));
      } catch {
        if (!stop.signal.aborted) setFound((now) => ({ query, page: wanted, status: "failed", places: now.query === query ? now.places : [], total: now.query === query ? now.places.length : 0 }));
      }
    }, wanted ? 0 : 250);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [query, wanted]);
  const more = useCallback(() => setPage((now) => ({ query, wanted: (now.query === query ? now.wanted : 0) + 1 })), [query]);
  const current = found.query === query && found.page === wanted;
  return query ? { query: found.query, places: found.places, total: found.total, status: current ? found.status : ("loading" as const), more }
    : { query: "", places: [], total: 0, status: "ready" as const, more };
}

/* What people have shared, all of it at once, because these places stand out at any zoom. */

interface Shared { places: Place[]; status: Status }
const WAITING: Shared = { places: [], status: "loading" };
const listeners = new Set<() => void>();
let shared = WAITING;
let started = false;

/** Places this person added that wait for review. Only they get these. */
let held: Row[] = [];
export function setHeld(rows: Row[]) {
  const before = new Set(held.map((row) => row.id));
  held = rows;
  shared = { ...shared, places: withHeld(shared.places.filter((p) => !before.has(p.id) || !p.waiting)) };
  listeners.forEach((listener) => listener());
}
const withHeld = (places: Place[]) => [...places, ...held.filter((row) => !places.some((p) => p.id === row.id)).map(toPlace)];

async function loadShared(again = false) {
  if (started && !again) return;
  started = true;
  try {
    shared = { places: withHeld((await ask("shared_places", {})).map(toPlace)), status: "ready" };
  } catch {
    started = false;
    shared = { places: [], status: "failed" };
  }
  listeners.forEach((listener) => listener());
}

/** After staff changed something. What was loaded before may be out of date. */
export function reloadShared() {
  squares.clear();
  seen.clear();
  return loadShared(true);
}

export const sharedLoaded = () => shared.status === "ready";
export const findShared = (id: string) => shared.places.find((p) => p.id === id);

/** Show a place as the database now has it, or take it away when nothing about it is shared anymore. */
export function putShared(id: string, row?: Row | null) {
  const others = shared.places.filter((p) => p.id !== id);
  shared = { ...shared, places: row ? [...others, toPlace(row)] : others };
  const before = seen.get(id);
  if (!row && before) seen.set(id, { ...before, answers: {}, dates: {}, capacity: undefined, notes: undefined, photos: undefined });
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function useShared(): Shared {
  useEffect(() => { loadShared(); }, []);
  return useSyncExternalStore(subscribe, () => shared, () => WAITING);
}

/** One place for its own page: from public maps, or one that closed. Leave the id out when the place is already here. */
export function useListedPlace(id: string | undefined): { place?: Place; status: Status } {
  const wanted = id && (LISTED_ID.test(id) || SHARED_ID.test(id)) ? id : undefined;
  const [answer, setAnswer] = useState<{ id: string; place?: Place; status: Status }>();
  useEffect(() => {
    if (!wanted || seen.has(wanted)) return;
    let gone = false;
    ask("get_place", { place_id: wanted }).then(
      (rows) => { if (!gone) setAnswer({ id: wanted, place: rows[0] && toPlace(rows[0]), status: "ready" }); },
      () => { if (!gone) setAnswer({ id: wanted, status: "failed" }); },
    );
    return () => { gone = true; };
  }, [wanted]);
  if (!wanted) return { status: "ready" };
  const place = seen.get(wanted);
  return place ? { place, status: "ready" } : answer?.id === wanted ? answer : { status: "loading" };
}

/** Where a repeated place went, for its old address. */
export function useMergedInto(id: string | undefined): string | undefined {
  const [into, setInto] = useState<{ id: string; to?: string }>();
  useEffect(() => {
    if (!id) return;
    let gone = false;
    ask("merged_into", { place: id }).then((to) => { if (!gone) setInto({ id, to: typeof to === "string" ? to : undefined }); }, () => {});
    return () => { gone = true; };
  }, [id]);
  return into?.id === id ? into?.to : undefined;
}
