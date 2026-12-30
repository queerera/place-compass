"use client";

import { useEffect, useState } from "react";
import { isDay } from "./dates";
import { ANSWERS, type Answer } from "./questions";
import { RUBRIC } from "./rubric";

/**
 * What OpenStreetMap says about access at a place. It comes from our own files in
 * public/openstreetmap, is never mixed with people's answers, and never changes
 * pins, filters, counts or badges. See scripts/build_openstreetmap_facts.py.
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
