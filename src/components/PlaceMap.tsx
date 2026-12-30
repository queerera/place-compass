"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as LibreMap } from "maplibre-gl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Place } from "@/lib/places";
import { Icon } from "./Icon";
import { MAP_STYLE } from "./mapStyle";
import { Pin } from "./Pin";

/** Pins closer than this many pixels are shown as one numbered group. */
const GROUP_DISTANCE = 58;
const LIMITS: [[number, number], [number, number]] = [[-73.37, 44.435], [-73.165, 44.548]];

interface Group { places: Place[]; lon: number; lat: number }

const boundsOf = (places: Place[]): [[number, number], [number, number]] => {
  const lons = places.map((p) => p.lon);
  const lats = places.map((p) => p.lat);
  return [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
};

function groupPlaces(map: LibreMap, places: Place[]): Group[] {
  const groups: (Group & { x: number; y: number })[] = [];
  for (const place of places) {
    const { x, y } = map.project([place.lon, place.lat]);
    const near = groups.find((g) => Math.hypot(g.x - x, g.y - y) < GROUP_DISTANCE);
    if (near) near.places.push(place);
    else groups.push({ places: [place], lon: place.lon, lat: place.lat, x, y });
  }
  return groups;
}

export function PlaceMap({ places, selectedId, onSelect, describe }: {
  places: Place[];
  selectedId?: string;
  onSelect: (id: string) => void;
  describe: (place: Place) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [, setZoomStep] = useState(0);
  const [, setStops] = useState(0);
  const layer = useRef<HTMLUListElement>(null);
  const focusNext = useRef<string[] | null>(null);
  const first = useRef(places);

  useEffect(() => {
    let created: LibreMap | undefined;
    let gone = false;
    (async () => {
      try {
        const lib = await import("maplibre-gl");
        // Load the label font first, or the first labels are drawn in another one.
        await document.fonts.load('16px "Atkinson Hyperlegible Next"').catch(() => {});
        if (gone || !box.current) return;
        lib.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs`);
        created = new lib.Map({
          container: box.current, style: MAP_STYLE, maxBounds: LIMITS, maxZoom: 19,
          center: [-73.2135, 44.4775], zoom: 14.6,
          dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
          locale: { "Map.Title": "Map of Burlington. Every place on it is also in the list." },
        });
        created.touchZoomRotate.disableRotation();
        created.keyboard.disableRotation();
        const now = created;
        // Regroup pins a few times during a zoom, and once when the map stops.
        now.on("zoom", () => setZoomStep(Math.round(now.getZoom() * 4)));
        now.on("moveend", () => setStops((n) => n + 1));
        now.on("resize", () => setStops((n) => n + 1));
        // Tapping a spot centers it, so nobody has to drag.
        now.on("click", (e) => now.easeTo({ center: e.lngLat }));
        setMap(now);
      } catch {
        if (!gone) setFailed(true); // No WebGL, for example. The list still works.
      }
    })();
    return () => {
      gone = true;
      created?.remove();
      setMap(null);
    };
  }, []);

  const groups = map ? groupPlaces(map, places) : [];

  // Keep pins on their spots while the map moves, without redrawing the page.
  const putPins = useCallback(() => {
    if (!map || !layer.current) return;
    for (const item of layer.current.children as HTMLCollectionOf<HTMLElement>) {
      const { x, y } = map.project([Number(item.dataset.lon), Number(item.dataset.lat)]);
      item.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${item.dataset.group ? "-104%" : "-94%"})`;
    }
  }, [map]);
  useEffect(() => {
    if (!map) return;
    map.on("move", putPins);
    return () => { map.off("move", putPins); };
  }, [map, putPins]);
  useLayoutEffect(() => {
    putPins();
    // A group disappears when it opens, so move focus to one of its places.
    if (focusNext.current && map && !map.isMoving()) {
      const ids = focusNext.current;
      focusNext.current = null;
      const target = [...(layer.current?.querySelectorAll<HTMLElement>("[data-ids]") ?? [])]
        .find((el) => el.dataset.ids?.split(" ").some((id) => ids.includes(id)));
      target?.focus({ preventScroll: true });
    }
  });

  const fit = useCallback((list: Place[]) => {
    if (list.length) map?.fitBounds(boundsOf(list), { padding: { top: 76, bottom: 40, left: 44, right: 72 }, maxZoom: 18.5 });
  }, [map]);

  // When a search or filter changes the list, show what is left.
  const shownIds = places.map((p) => p.id).join(" ");
  const latest = useRef(places);
  latest.current = places;
  const lastIds = useRef(first.current.map((p) => p.id).join(" "));
  useEffect(() => {
    if (!map || shownIds === lastIds.current) return;
    lastIds.current = shownIds;
    fit(latest.current);
  }, [map, shownIds, fit]);

  const open = (group: Group) => {
    focusNext.current = group.places.map((p) => p.id);
    fit(group.places);
  };

  return (
    <div className="map">
      <div ref={box} className="map-box" />
      {failed && <p className="map-message">The map can’t be shown on this device. Every place is in the list.</p>}
      {map && createPortal(
        <ul ref={layer} className="plain">
          {groups.map((group) => {
            const [place] = group.places;
            const many = group.places.length > 1;
            const ids = group.places.map((p) => p.id).join(" ");
            return (
              <li key={place.id} data-lon={group.lon} data-lat={group.lat} data-group={many || undefined}>
                {many ? (
                  <button type="button" className="map-group" data-ids={ids} data-selected={group.places.some((p) => p.id === selectedId) || undefined} aria-label={`${group.places.length} places near ${place.name}. Zoom in`} onClick={(e) => { e.stopPropagation(); open(group); }}>
                    {group.places.length}
                  </button>
                ) : (
                  <button type="button" className="map-pin" data-ids={ids} aria-pressed={place.id === selectedId} aria-label={`${place.name}, ${place.type}. ${describe(place)}`} onClick={(e) => { e.stopPropagation(); onSelect(place.id); }}>
                    <Pin place={place} size={56} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>,
        map.getCanvasContainer(),
      )}
      {map && (
        <div className="map-buttons">
          <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}><Icon name="plus" /></button>
          <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}><Icon name="minus" /></button>
          <button type="button" aria-label="Show all places" onClick={() => fit(places)}><Icon name="all" /></button>
        </div>
      )}
      <p className="map-credit">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://overturemaps.org">Overture Maps</a></p>
    </div>
  );
}
