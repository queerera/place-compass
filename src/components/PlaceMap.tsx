"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Map as LibreMap } from "maplibre-gl";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { lastSpot, metersFrom, setLastSpot, START, type Bounds, type Spot } from "@/lib/listed";
import { osmPin, type Place } from "@/lib/places";
import { createMap } from "./createMap";
import { Icon } from "./Icon";
import { Pin } from "./Pin";

/** Pins closer than this many pixels are shown as one numbered group. */
const GROUP_DISTANCE = 58;
/** Small pins never overlap: the ones without room wait until someone zooms in. */
const QUIET_DISTANCE = 38;
const QUIET_MOST = 120;
/** Pins with facts from OpenStreetMap are bigger than unknown ones, and smaller than checked ones. */
const FACT_SIZE = 46;
/** From this zoom, about a town across, places with facts from OpenStreetMap can appear. */
const FACT_ZOOM = 12;
/** How many matches the map moves to show. A search finds at most 40 at a time. */
const NEAREST = 40;
/** From this zoom, about four blocks across on a phone, every place from public maps can appear. */
const CLOSE_ZOOM = 16;
/** What the map shows: its middle, and its edges once it is close enough for every place. */
export interface View { middle: Spot; close?: Bounds }
const at = ({ lon, lat, zoom }: Spot) => ({ center: [lon, lat] as [number, number], zoom });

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

/** Controls that float over the map. */
const COVERS = ".explore-tools .search, .filter-button, .view-switch, .map-buttons button, .map-credit";

/** The small pins that fit on the screen now, in the order given. They are never counted in a group. */
function quietPins(map: LibreMap, quiet: Place[], groups: Group[], selectedId: string | undefined, all: boolean, facts: Place[]): Place[] {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const taken = groups.map((g) => { const { x, y } = map.project([g.lon, g.lat]); return { x, y, side: 48, above: 58 }; });
  // Pins half hidden by the search box or the buttons would be hard to tap.
  const { left, top } = map.getContainer().getBoundingClientRect();
  const covers = [...document.querySelectorAll(COVERS)].map((el) => el.getBoundingClientRect());
  const covered = (x: number, y: number) => covers.some((c) => x + 18 > c.left - left && x - 18 < c.right - left && y + 4 > c.top - top && y - 36 < c.bottom - top);
  const shown: Place[] = [];
  const middle = map.getCenter();
  const near = facts.map((p) => ({ p, away: Math.hypot((p.lon - middle.lng) * 0.72, p.lat - middle.lat) })).sort((a, b) => a.away - b.away).map(({ p }) => p);
  const inFacts = new Set(facts.map((p) => p.id));
  // Places with facts go first, so an unknown place never takes their room.
  const inOrder = [...near, ...quiet.filter((p) => !inFacts.has(p.id))];
  const chosen = inOrder.find((p) => p.id === selectedId);
  for (const place of chosen ? [chosen, ...inOrder] : inOrder) {
    if (shown.length >= QUIET_MOST) break;
    if (place !== chosen && place.listed && !all && !inFacts.has(place.id)) continue;
    if (place === chosen && shown.length) continue;
    const { x, y } = map.project([place.lon, place.lat]);
    if (x < -60 || y < -60 || x > width + 60 || y > height + 60) continue;
    const size = osmPin(place) ? FACT_SIZE + 2 : QUIET_DISTANCE;
    if (place !== chosen && (covered(x, y) || taken.some((t) => Math.abs(t.x - x) < Math.max(t.side, (t.side + size) / 2) && y > t.y - t.above && y < t.y + size))) continue;
    taken.push({ x, y, side: size, above: size });
    shown.push(place);
  }
  return shown;
}

export function PlaceMap({ places, facts, quiet, narrowed, from, fitKey, problem, selectedId, onSelect, onBackground, onView, describe }: {
  /** Places people have added something to. They stand out, and groups count only these. */
  places: Place[];
  /** Places only OpenStreetMap has access facts for. Their pins show the facts with a dashed outline. Groups leave them out. */
  facts: Place[];
  /** Places nobody has added anything to, shown as small pins. */
  quiet: Place[];
  /** Someone searched or filtered, so matches show at any zoom. */
  narrowed: boolean;
  /** Where the search or filter began. The map shows the matches nearest to it. */
  from: Spot;
  /** The map moves to fit its places when this changes. */
  fitKey: string;
  /** Shown when some places are missing. */
  problem?: string;
  selectedId?: string;
  onSelect: (id: string) => void;
  /** Called when someone taps the map itself. Without it, the tap centers the map. */
  onBackground?: () => void;
  /** Called when the map has stopped somewhere. */
  onView: (view: View) => void;
  describe: (place: Place) => string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [, setZoomStep] = useState(0);
  const [, setStops] = useState(0);
  const layer = useRef<HTMLUListElement>(null);
  const focusNext = useRef<string[] | null>(null);
  const background = useRef(onBackground);
  const viewed = useRef(onView);
  useEffect(() => { background.current = onBackground; viewed.current = onView; });

  useEffect(() => {
    let created: LibreMap | undefined;
    let gone = false;
    (async () => {
      try {
        if (!box.current) return;
        created = await createMap(box.current, { ...at(lastSpot()), title: "Map of New England. The places on it are also in the list." });
        if (gone) return created.remove();
        const now = created;
        // Regroup pins a few times during a zoom, and once when the map stops.
        now.on("zoom", () => setZoomStep(Math.round(now.getZoom() * 4)));
        const stopped = () => {
          setStops((n) => n + 1);
          if (!now.getContainer().clientWidth) return; // Behind the list on a phone.
          const { lng: lon, lat } = now.getCenter();
          const middle = { lon, lat, zoom: now.getZoom() };
          const edges = now.getBounds();
          setLastSpot(middle);
          viewed.current({ middle, close: middle.zoom >= CLOSE_ZOOM ? { west: edges.getWest(), south: edges.getSouth(), east: edges.getEast(), north: edges.getNorth() } : undefined });
        };
        now.on("moveend", stopped);
        now.on("resize", stopped);
        stopped();
        // Tapping a spot centers it, so nobody has to drag.
        now.on("click", (e) => (background.current ? background.current() : now.easeTo({ center: e.lngLat })));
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

  // The first pins are placed before the buttons exist, so place them again once they do.
  useLayoutEffect(() => { if (map) setStops((n) => n + 1); }, [map]);

  const groups = map ? groupPlaces(map, places) : [];
  const close = map !== null && map.getZoom() >= CLOSE_ZOOM;
  const small = map ? quietPins(map, quiet, groups, selectedId, narrowed || close, narrowed || map.getZoom() >= FACT_ZOOM ? facts : []) : [];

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

  /** Filters can match thousands of places all over New England, so go to the nearest ones. */
  const nearest = useCallback((list: Place[]) => {
    if (list.length <= NEAREST) return list;
    const away = (p: Place) => metersFrom(from, p);
    return [...list].sort((a, b) => away(a) - away(b)).slice(0, NEAREST);
  }, [from]);

  const fit = useCallback((list: Place[]) => {
    if (!map || !list.length) return;
    // Leave room for the search box, which floats over the map on phones.
    const top = map.getContainer().clientWidth < 720 ? 150 : 76;
    const tall = map.getContainer().clientHeight > 420;
    map.fitBounds(boundsOf(list), { padding: tall ? { top, bottom: 60, left: 44, right: 72 } : 40, maxZoom: list.length === 1 ? 16.5 : 18.5, maxDuration: 1500 /* A longer flight becomes a jump. */ });
  }, [map]);

  // When a search or filter changes the list, show what is left.
  const wide = narrowed ? [...places, ...quiet] : places;
  const latest = useRef({ wide, all: [...places, ...facts, ...quiet] });
  latest.current = { wide, all: [...places, ...facts, ...quiet] };
  const lastKey = useRef(fitKey);
  useEffect(() => {
    if (!map || fitKey === lastKey.current) return;
    lastKey.current = fitKey;
    if (narrowed) fit(nearest(latest.current.wide));
  }, [map, fitKey, fit, nearest, narrowed]);

  // Move a chosen pin out from under the card or the search box.
  useEffect(() => {
    const place = latest.current.all.find((p) => p.id === selectedId);
    if (!map || !place) return;
    const { x, y } = map.project([place.lon, place.lat]);
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const card = map.getContainer().closest(".explore-map")?.querySelector<HTMLElement>(".place-card")?.offsetHeight ?? 0;
    const top = width < 720 ? 170 : 60;
    const bottom = height - card;
    const alone = narrowed && latest.current.wide.length === 1;
    if (alone || x < 40 || x > width - 76 || y < top + 20 || y > bottom - 10) {
      map.easeTo({ center: [place.lon, place.lat], zoom: alone ? Math.max(map.getZoom(), 16.5) : map.getZoom(), offset: [0, (top + bottom) / 2 + 24 - height / 2] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selectedId]);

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
          {small.map((place) => (
            <li key={place.id} data-lon={place.lon} data-lat={place.lat}>
              <button type="button" className={osmPin(place) ? "map-pin facts" : "map-pin quiet"} data-ids={place.id} aria-pressed={place.id === selectedId} aria-label={`${place.name}, ${place.type}. ${describe(place)}`} onClick={(e) => { e.stopPropagation(); onSelect(place.id); }}>
                <Pin place={place} size={osmPin(place) ? FACT_SIZE : 36} />
              </button>
            </li>
          ))}
        </ul>,
        map.getCanvasContainer(),
      )}
      {map && !selectedId && (problem || (!close && (!narrowed || facts.length > small.length))) && <p className="map-hint">{problem ?? "Zoom in to see more places"}</p>}
      {map && (
        <div className="map-buttons">
          <button type="button" aria-label="Zoom in" onClick={() => map.zoomIn()}><Icon name="plus" /></button>
          <button type="button" aria-label="Zoom out" onClick={() => map.zoomOut()}><Icon name="minus" /></button>
          <button type="button" aria-label={narrowed ? "Show all matches" : "Go back to the start"} onClick={() => (narrowed ? fit(wide) : map.easeTo(at(START)))}><Icon name="all" /></button>
        </div>
      )}
    </div>
  );
}
