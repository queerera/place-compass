"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Place } from "@/lib/places";
import { PlaceTile } from "./PlaceTile";

const STEP = 40;

/** A long list of places, a part at a time. Give it a new key when the search changes, so it starts over. */
export function PlaceList({ places, total = places.length, onMore, children }: {
  places: Place[];
  /** How many there are, when only some have loaded. */
  total?: number;
  /** Called when the list needs places that have not loaded. */
  onMore?: () => void;
  children?: (place: Place) => ReactNode;
}) {
  const [most, setMost] = useState(STEP);
  const list = useRef<HTMLUListElement>(null);
  const focusAt = useRef<number | undefined>(undefined);
  useEffect(() => {
    // The button may be gone, so move to the first place it added.
    const added = focusAt.current === undefined ? undefined : list.current?.children[focusAt.current];
    if (!added) return;
    added.querySelector<HTMLElement>("a")?.focus();
    focusAt.current = undefined;
  }, [most, places.length]);
  const left = total - most;
  return (
    <>
      <ul ref={list} className="plain tiles">{places.slice(0, most).map((p) => <PlaceTile key={p.id} place={p}>{children?.(p)}</PlaceTile>)}</ul>
      {left > 0 && (
        <button type="button" className="button secondary show-more" onClick={() => { focusAt.current = most; setMost(most + STEP); if (most + STEP > places.length && places.length < total) onMore?.(); }}>
          Show {Math.min(STEP, left)} more of {left.toLocaleString("en-US")}
        </button>
      )}
    </>
  );
}
