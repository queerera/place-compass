"use client";

import type { Place } from "@/lib/places";
import { DIRECTIONS, useDevice } from "@/lib/store";
import { Icon } from "./Icon";

/** Opens the map app chosen in Settings. Nothing is sent until someone taps it. */
export function DirectionsLink({ place }: { place: Place }) {
  const { prefs } = useDevice();
  const app = DIRECTIONS.find((d) => d.value === prefs.directions) ?? DIRECTIONS[0];
  return (
    <a className="with-icon tap" href={app.link(`${place.lat},${place.lon}`)} target="_blank" rel="noopener noreferrer">
      <Icon name="route" size={20} />Directions<span className="sr-only"> to {place.name} in {app.label}</span>
    </a>
  );
}
