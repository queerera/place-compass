"use client";

import { useEffect, useSyncExternalStore } from "react";
import { LISTED_ID, type Place, type PlaceIcon } from "./places";

type Row = [id: string, name: string, type: string, icon: PlaceIcon, address: string, lon: number, lat: number];
interface Listed { places: Place[]; status: "loading" | "ready" | "failed" }

const WAITING: Listed = { places: [], status: "loading" };
const listeners = new Set<() => void>();
let state = WAITING;
let started = false;

function set(next: Listed) {
  state = next;
  listeners.forEach((listener) => listener());
}

async function load() {
  if (started) return;
  started = true;
  try {
    const answer = await fetch("/data/public-places.json");
    if (!answer.ok) throw new Error(String(answer.status));
    const rows = (await answer.json()) as Row[];
    set({ places: rows.map(([id, name, type, icon, address, lon, lat]) => ({ id, name, type, icon, address, lon, lat, listed: true, answers: {}, dates: {} })), status: "ready" });
  } catch {
    started = false; // The next page that needs the list tries again.
    set({ places: [], status: "failed" });
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The whole list is one file from our own site, so nobody learns which place someone looks at. */
export function useListed(): Listed {
  useEffect(() => { load(); }, []);
  return useSyncExternalStore(subscribe, () => state, () => WAITING);
}

export const findListed = (id: string) => (LISTED_ID.test(id) ? state.places.find((p) => p.id === id) : undefined);
