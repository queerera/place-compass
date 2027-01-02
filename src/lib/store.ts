"use client";

import { useMemo, useSyncExternalStore } from "react";
import { findListed, useListedPlace, useShared } from "./listed";
import { clearPhotos, movePhotos } from "./photos";
import { currentId, hasAnswers, LISTED_ID, OLD_IDS, placeFromOwn, SHARED_ID, type Check, type ListedPlace, type OwnPlace, type Place, type PlaceIcon } from "./places";
import { parseCheck, parseOwn, record, text } from "./parse";
import { QUESTIONS, type QuestionKey } from "./questions";
import { CAPACITY, RUBRIC_KEYS } from "./rubric";

/**
 * Everything here stays on this device. "My needs" and saved places can hint at
 * someone's disability or identity, so they are not sent anywhere. Answers and
 * added places leave only through share.ts, for someone who is signed in.
 */
export interface DeviceState {
  saved: string[];
  needs: QuestionKey[];
  checks: Record<string, Check>;
  added: OwnPlace[];
  /** Copies of the public-map places someone saved or answered, so a new map file can’t lose them. */
  kept: ListedPlace[];
  /** The display name on the profile page. */
  name?: string;
  prefs: Prefs;
}

export const TEXT_SIZES = [
  { value: "normal", label: "Normal" },
  { value: "large", label: "Large" },
  { value: "largest", label: "Extra large" },
] as const;
export const DIRECTIONS = [
  { value: "google", label: "Google Maps", link: (at: string) => `https://www.google.com/maps/dir/?api=1&destination=${at}` },
  { value: "apple", label: "Apple Maps", link: (at: string) => `https://maps.apple.com/?daddr=${at}` },
  { value: "osm", label: "OpenStreetMap", link: (at: string) => `https://www.openstreetmap.org/directions?to=${at}` },
] as const;
export interface Prefs {
  text: (typeof TEXT_SIZES)[number]["value"];
  start: "map" | "list";
  directions: (typeof DIRECTIONS)[number]["value"];
}
export const MAX_NAME = 40;

const STORAGE_KEY = "place-compass:v1";
const PREFS: Prefs = { text: "normal", start: "map", directions: "google" };
const EMPTY: DeviceState = { saved: [], needs: [], checks: {}, added: [], kept: [], prefs: PREFS };
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: DeviceState = EMPTY;

const isQuestion = (key: unknown): key is QuestionKey => QUESTIONS.some((q) => q.key === key);
/** A place other people can see too: from public maps, or added by a member. */
const onMap = (id: string) => LISTED_ID.test(id) || SHARED_ID.test(id);
const ICONS: readonly PlaceIcon[] = ["cafe", "food", "shop", "arts", "library", "park", "clinic", "community", "transit"];

function parseListed(value: unknown): ListedPlace | undefined {
  const { id, name, type, icon, address, state, lon, lat } = record(value);
  if (typeof id !== "string" || !onMap(id) || !text(name) || typeof lon !== "number" || typeof lat !== "number") return undefined;
  return { id, name: text(name)!, type: text(type) ?? "Place", icon: ICONS.find((i) => i === icon) ?? "community", address: text(address) ?? "", state: typeof state === "string" && /^[A-Z]{2}$/.test(state) ? state : undefined, lon, lat };
}

function parsePrefs(value: unknown): Prefs {
  const data = record(value);
  return {
    text: TEXT_SIZES.find((size) => size.value === data.text)?.value ?? PREFS.text,
    start: data.start === "list" ? "list" : "map",
    directions: DIRECTIONS.find((app) => app.value === data.directions)?.value ?? PREFS.directions,
  };
}

/** Read stored text, dropping anything that is not in the expected shape. */
export function parseState(raw: string | null): DeviceState {
  if (!raw) return EMPTY;
  try {
    const data = record(JSON.parse(raw));
    const added = Array.isArray(data.added) ? data.added.map(parseOwn).filter((p) => p !== undefined) : [];
    const kept = Array.isArray(data.kept) ? data.kept.map(parseListed).filter((p) => p !== undefined) : [];
    const saved = Array.isArray(data.saved) ? [...new Set<string>(data.saved.map(currentId))] : [];
    // The first test version kept bare answers, with no dates.
    const old = Object.entries(record(data.answers)).map(([id, answers]) => [id, { answers }] as const);
    const checks = [...old, ...Object.entries(record(data.checks))].map(([id, check]) => [currentId(id), parseCheck(check)] as const);
    for (const place of OLD_IDS.values()) {
      const used = saved.includes(place.id) || checks.some(([id]) => id === place.id);
      if (used && !kept.some((p) => p.id === place.id)) kept.push(place);
    }
    const known = new Set([...added, ...kept].map((p) => p.id));
    return {
      saved: saved.filter((id) => known.has(id)),
      needs: Array.isArray(data.needs) ? data.needs.filter(isQuestion) : [],
      checks: Object.fromEntries(checks.filter(([id]) => known.has(id))),
      added,
      kept,
      name: text(data.name)?.slice(0, MAX_NAME),
      prefs: parsePrefs(data.prefs),
    };
  } catch {
    return EMPTY;
  }
}

function read(): DeviceState {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return cached; // Storage is blocked: keep what this visit has.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseState(raw);
  }
  return cached;
}

function write(next: DeviceState) {
  cached = next;
  try {
    const raw = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
  } catch {
    // Storage is blocked or full: the change lasts for this visit only.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

/** Keep a copy of each public-map place that is saved or has answers, and drop the others. */
function withKept(state: DeviceState): DeviceState {
  const ids = [...new Set([...state.saved, ...Object.keys(state.checks)])].filter(onMap);
  const kept = ids.map((id) => {
    const place = findListed(id) ?? state.kept.find((p) => p.id === id);
    if (!place) return undefined;
    const { name, type, icon, address, state: st, lon, lat } = place;
    return { id, name, type, icon, address, state: st, lon, lat };
  });
  return { ...state, kept: kept.filter((p) => p !== undefined) };
}

export const toggleSaved = (id: string) => write(withKept({ ...read(), saved: toggle(read().saved, id) }));
export const toggleNeed = (key: QuestionKey) => write({ ...read(), needs: toggle(read().needs, key) });

export const setName = (name: string) => write({ ...read(), name: name.trim().slice(0, MAX_NAME) || undefined });
export const setPrefs = (change: Partial<Prefs>) => write({ ...read(), prefs: { ...read().prefs, ...change } });

export function savePlace(id: string, check: Check, own?: OwnPlace) {
  const state = read();
  write(withKept({
    ...state,
    checks: { ...state.checks, [id]: check },
    added: own ? [...state.added.filter((p) => p.id !== id), own] : state.added,
  }));
}

export async function removeOwnPlace(id: string) {
  const { saved, checks, added, ...rest } = read();
  await clearPhotos(id).catch(() => {});
  write({
    ...rest,
    saved: saved.filter((other) => other !== id),
    checks: Object.fromEntries(Object.entries(checks).filter(([other]) => other !== id)),
    added: added.filter((p) => p.id !== id),
  });
}

/** After sharing: what everyone can see no longer needs a copy here. A place that was only here gets its shared id. */
export async function settlePlace(id: string, sharedId: string, left?: Check) {
  if (id !== sharedId) await movePhotos(id, sharedId).catch(() => {});
  const { [id]: _, ...checks } = read().checks;
  write(withKept({
    ...read(),
    saved: read().saved.map((other) => (other === id ? sharedId : other)),
    checks: left ? { ...checks, [sharedId]: left } : checks,
    added: read().added.filter((p) => p.id !== id),
  }));
}

export async function clearDevice() {
  write(EMPTY);
  await clearPhotos();
}

const nothing = () => () => {};
/** False until the page has read what this device holds. */
export const useReady = () => useSyncExternalStore(nothing, () => true, () => false);

export function useDevice() {
  const state = useSyncExternalStore(subscribe, read, () => EMPTY);
  const places = useMemo(
    () => [...state.added.map(placeFromOwn), ...state.kept.map((p): Place => ({ ...p, listed: LISTED_ID.test(p.id), answers: {}, dates: {} }))]
      .map((place) => ({ ...place, ...state.checks[place.id] })),
    [state.added, state.kept, state.checks],
  );
  return { ...state, places };
}

/** For each question, the answer that was checked last. The first one wins a tie. */
export function mergeChecks(mine: Check, other: Check): Check {
  const merged: Check = { answers: { ...other.answers }, dates: { ...other.dates }, capacity: other.capacity, notes: mine.notes ?? other.notes };
  for (const key of RUBRIC_KEYS) {
    const [here, there] = [mine, other].map((check) => (key === CAPACITY ? check.capacity : check.answers[key]));
    if (here === undefined || (there !== undefined && (other.dates[key] ?? "") > (mine.dates[key] ?? ""))) continue;
    if (key === CAPACITY) merged.capacity = mine.capacity;
    else merged.answers[key] = mine.answers[key];
    merged.dates[key] = mine.dates[key];
  }
  return merged;
}

/** Everything in useDevice, plus the places people have shared something about. */
export function useKnown() {
  const device = useDevice();
  const shared = useShared();
  const places = useMemo(() => {
    const others = new Map(shared.places.map((p) => [p.id, p]));
    const here = device.places.map((place) => {
      const other = others.get(place.id);
      if (!other) return place;
      others.delete(place.id);
      const merged = mergeChecks(place, other);
      // A mark on the shared answer says nothing about a different one on this device.
      const same = (key: string) => (key === CAPACITY ? merged.capacity === other.capacity : merged.answers[key] === other.answers[key]);
      return {
        ...place, ...merged, own: place.own ?? other.own, photos: other.photos, goneOn: other.goneOn, waiting: other.waiting,
        verified: Object.fromEntries(Object.entries(other.verified ?? {}).filter(([key]) => same(key))), imported: other.imported?.filter(same),
      };
    });
    return [...here, ...others.values()];
  }, [device.places, shared.places]);
  return { ...device, places, shared: shared.status };
}

/** The first list, plus the places from the others that it doesn't have. */
export function withPlaces(first: Place[], ...others: Place[][]): Place[] {
  const all = new Map(first.map((p) => [p.id, p]));
  for (const place of others.flat()) if (!all.has(place.id)) all.set(place.id, place);
  return [...all.values()];
}

/** One place, from this device or from public maps. */
export function usePlace(id: string) {
  const known = useKnown();
  const here = known.places.find((p) => p.id === id);
  // A place that a member added comes with the shared ones, unless it has closed.
  const first = SHARED_ID.test(id) && known.shared !== "ready";
  const listed = useListedPlace(here || first ? undefined : id);
  const status = here ? "ready" : first ? known.shared : listed.status;
  return { ...known, place: here ?? listed.place, status };
}

/** Whether people have added something about a place: answers, notes, photos, or the place itself. */
export const isEnriched = (place: Place, withPhotos: ReadonlySet<string>) =>
  Boolean(place.own) || hasAnswers(place) || Boolean(place.notes) || Boolean(place.photos?.length) || withPhotos.has(place.id);
