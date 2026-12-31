"use client";

import { useEffect, useState } from "react";
import { isDay } from "./dates";
import type { Status } from "./listed";
import type { OsmPin, Place, PlaceIcon } from "./places";
import { ANSWERS, type Answer } from "./questions";
import { RUBRIC } from "./rubric";

/**
 * What OpenStreetMap says about access at a place. It comes from our own files in
 * public/openstreetmap and is never mixed with people's answers. The map shows it
 * with dashed pins, filters mark it as unchecked, and it never changes group
 * counts or badges. See scripts/build_openstreetmap_facts.py.
 */
export interface OsmFacts {
  /** The day someone last changed anything in the OpenStreetMap record. It is not a day anyone checked these facts. */
  edited: string;
  facts: { key: string; label: string; help: string; value: Answer }[];
  note?: string;
}

/** OpenStreetMap facts that don't mean the same as any of our questions. */
const OTHERS = [
  { key: "wheelchair", label: "Wheelchair access", help: "One answer for the entrance and the rooms inside. “Sometimes” means only part of the place, or a small step at the door." },
  { key: "wifi", label: "Wi-Fi", help: "It may cost money or be only for customers." },
];
const KINDS = [OTHERS[0], ...RUBRIC.flatMap((section) => section.items), OTHERS[1]];

const files = new Map<string, Promise<Record<string, unknown>>>();

/** Each file holds about a hundred places, so a request doesn't say which one someone opened. */
function loadFile(name: string) {
  let file = files.get(name);
  if (!file) {
    file = fetch(`/openstreetmap/${name}.json`).then((answer) => {
      if (!answer.ok) throw new Error(`openstreetmap/${name}: ${answer.status}`);
      return answer.json();
    });
    files.set(name, file);
    file.catch(() => files.delete(name)); // Try again next time.
  }
  return file;
}

function read(value: unknown): OsmFacts | undefined {
  const { edited, facts, note } = (value ?? {}) as { edited?: unknown; facts?: Record<string, unknown>; note?: unknown };
  if (!isDay(edited)) return undefined;
  const known = KINDS.flatMap(({ key, label, help }) => {
    const answer = ANSWERS.find((a) => a === facts?.[key]);
    return answer ? [{ key, label, help, value: answer }] : [];
  });
  const text = typeof note === "string" && note ? note : undefined;
  return known.length || text ? { edited, facts: known, note: text } : undefined;
}

export function useOsmFacts(id: string): OsmFacts | undefined {
  const [found, setFound] = useState<{ id: string; facts?: OsmFacts }>();
  useEffect(() => {
    const [, place, number] = /^osm-([nwr](\d+))$/.exec(id) ?? [];
    if (!place) return;
    let gone = false;
    // Without the file, the page simply shows no OpenStreetMap facts.
    loadFile(number.padStart(2, "0").slice(-2)).then((file) => { if (!gone) setFound({ id, facts: read(file[place]) }); }, () => {});
    return () => { gone = true; };
  }, [id]);
  return found?.id === id ? found.facts : undefined;
}

/** The part of the facts that a pin can show. */
export function pinOf(found: OsmFacts | undefined): OsmPin | undefined {
  const says = (key: string) => found?.facts.find((fact) => fact.key === key)?.value;
  const wheelchair = says("wheelchair");
  const accessible = says("accessible_restroom") === "yes";
  const allGender = says("all_gender_restrooms") === "yes";
  const restroom = says("has_restrooms") === "yes" || accessible || allGender;
  return wheelchair || restroom ? { wheelchair, restroom, accessible, allGender } : undefined;
}

/* Every place whose facts a pin can show, all of New England at once, so they can stand out before the map is close. */

type Row = [id: string, name: string, type: string, icon: PlaceIcon, address: string, town: string, state: string, lon: number, lat: number, wheelchair: string, restroom: 0 | 1, accessible: 0 | 1, allGender: 0 | 1];
const NONE: ReadonlyMap<string, Place & { osm: OsmPin }> = new Map();
let mapped: Promise<typeof NONE> | undefined;

function loadMapped() {
  mapped ??= fetch("/openstreetmap/map.json").then(async (answer) => {
    if (!answer.ok) throw new Error(`openstreetmap/map: ${answer.status}`);
    return new Map((await answer.json() as Row[]).map(([number, name, type, icon, address, town, state, lon, lat, wheelchair, restroom, accessible, allGender]) => {
      const id = `osm-${number}`;
      return [id, {
        id, name, type, icon, address: [address, town].filter(Boolean).join(", "), state, lon, lat, listed: true, answers: {}, dates: {},
        osm: { wheelchair: ANSWERS.find((a) => a === wheelchair), restroom: Boolean(restroom), accessible: Boolean(accessible), allGender: Boolean(allGender) },
      }];
    }));
  });
  mapped.catch(() => { mapped = undefined; }); // Try again next time.
  return mapped;
}

export function useOsmPins() {
  const [found, setFound] = useState<{ pins: typeof NONE; status: Status }>({ pins: NONE, status: "loading" });
  useEffect(() => {
    let gone = false;
    // Without the file, these places keep their small unknown pins.
    loadMapped().then((all) => { if (!gone) setFound({ pins: all, status: "ready" }); }, () => { if (!gone) setFound({ pins: NONE, status: "failed" }); });
    return () => { gone = true; };
  }, []);
  return found;
}
