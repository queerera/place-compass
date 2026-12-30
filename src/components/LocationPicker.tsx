"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as LibreMap } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { lastSpot, NEW_ENGLAND } from "@/lib/listed";
import { createMap } from "./createMap";
import { Icon } from "./Icon";

export type Spot = [lon: number, lat: number];

/** Move the map until the pin in the middle is on the entrance. */
export function LocationPicker({ value, onChange }: { value?: Spot; onChange: (spot: Spot) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LibreMap | null>(null);
  const [message, setMessage] = useState("");
  const first = useRef(value);
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; });

  useEffect(() => {
    let created: LibreMap | undefined;
    let gone = false;
    (async () => {
      try {
        if (!box.current) return;
        created = await createMap(box.current, { center: first.current ?? [lastSpot().lon, lastSpot().lat], zoom: first.current ? 17 : 14.6, title: "Map for choosing the location. Use the arrow keys to move it." });
        if (gone) return created.remove();
        const now = created;
        let last = now.getCenter();
        // Zooming alone doesn't choose a spot.
        now.on("moveend", () => {
          const center = now.getCenter();
          if (Math.hypot(center.lng - last.lng, center.lat - last.lat) < 1e-6) return;
          last = center;
          change.current([Number(center.lng.toFixed(5)), Number(center.lat.toFixed(5))]);
        });
        now.on("click", (e) => now.easeTo({ center: e.lngLat }));
        setMap(now);
      } catch {
        if (!gone) setMessage("The map can’t be shown on this device. You can use your location if you are at the place.");
      }
    })();
    return () => {
      gone = true;
      created?.remove();
    };
  }, []);

  const locate = () => {
    setMessage("Finding you…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const { west, south, east, north } = NEW_ENGLAND;
        if (coords.longitude < west || coords.longitude > east || coords.latitude < south || coords.latitude > north) {
          setMessage("You are outside New England, which is all this test version covers.");
          return;
        }
        const spot: Spot = [Number(coords.longitude.toFixed(5)), Number(coords.latitude.toFixed(5))];
        map?.jumpTo({ center: spot, zoom: 18 });
        onChange(spot);
        setMessage("The pin is at your location. Move the map if the entrance is somewhere else.");
      },
      () => setMessage("Your location isn’t available. Move the map instead."),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="picker">
      <div className="picker-map">
        <div ref={box} className="map-box" />
        <span className="picker-pin"><Icon name="pin" size={48} filled /></span>
        {map && (
          <div className="map-buttons">
            <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}><Icon name="plus" /></button>
            <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}><Icon name="minus" /></button>
          </div>
        )}
        <p className="map-credit">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></p>
      </div>
      <button type="button" className="button secondary small" onClick={locate}><Icon name="locate" size={22} />Use my location</button>
      <p role="status">{message || (value ? "Location chosen." : "")}</p>
    </div>
  );
}
