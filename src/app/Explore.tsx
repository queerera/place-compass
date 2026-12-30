"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { PlaceMap } from "@/components/PlaceMap";
import { PlaceList } from "@/components/PlaceList";
import { useAllPhotos } from "@/lib/photos";
import { hasAnswers, sameSpot, searchPlaces, type Place } from "@/lib/places";
import { ANSWER_LABELS, CARD_QUESTIONS, type QuestionKey } from "@/lib/questions";
import { isEnriched, useEveryPlace } from "@/lib/store";
import { FilterSheet } from "./FilterSheet";
import { PlaceCard } from "./PlaceCard";

const describe = (p: Place) =>
  hasAnswers(p) ? CARD_QUESTIONS.map((q) => `${q.label}: ${ANSWER_LABELS[p.answers[q.key] ?? "not_set"]}`).join(". ") : "No answers yet";

export function Explore() {
  const { places, needs, prefs, listed } = useEveryPlace();
  const photos = useAllPhotos();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<QuestionKey[]>([]);
  const [useNeeds, setUseNeeds] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [chosenView, setView] = useState<"map" | "list">();
  const view = chosenView ?? prefs.start;
  const [selectedId, setSelectedId] = useState<string>();
  const mapArea = useRef<HTMLElement>(null);

  const wanted = new Set([...filters, ...(useNeeds ? needs : [])]);
  const meets = (p: Place) => [...wanted].every((key) => p.answers[key] === "yes");
  const wantedKey = [...wanted].join(" ");
  const shown = useMemo(
    () => searchPlaces(places, query).filter((p) => !wantedKey || wantedKey.split(" ").every((key) => p.answers[key] === "yes")),
    [places, query, wantedKey],
  );
  // Places people have added something to stand out. The rest are small pins, left out of the group counts.
  const [standing, quiet] = useMemo(() => {
    const withPhotos = new Set(photos?.map((photo) => photo.placeId));
    const stands = (p: Place) => isEnriched(p, withPhotos);
    return [shown.filter(stands), shown.filter((p) => !stands(p))];
  }, [shown, photos]);
  const narrowed = Boolean(query.trim() || wantedKey);
  const selected = shown.find((p) => p.id === selectedId);
  const active = filters.length + (useNeeds && needs.length ? 1 : 0);

  const search = (text: string) => {
    setQuery(text);
    const found = searchPlaces(places, text).filter(meets);
    if (text.trim() && found.length === 1) setSelectedId(found[0].id);
  };
  const clearFilters = () => {
    setFilters([]);
    setUseNeeds(false);
  };
  const closeCard = () => {
    // Keep keyboard focus on the map when the card that held it goes away.
    if (mapArea.current?.querySelector(".place-card")?.contains(document.activeElement)) {
      mapArea.current.querySelector<HTMLElement>('.map-pin[aria-pressed="true"], [data-selected]')?.focus({ preventScroll: true });
    }
    setSelectedId(undefined);
  };
  const close = useRef(closeCard);
  useEffect(() => { close.current = closeCard; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) close.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const nothing = (
    <div className="empty">
      <p>{wanted.size > 0 ? "No places match. Most places don’t have answers yet, so filters may hide places that would work for you." : "No places match your search."}</p>
      {listed === "failed" && <p>Places from public maps couldn’t be loaded, so some may be missing.</p>}
      <button type="button" className="button secondary" onClick={() => { setQuery(""); clearFilters(); }}>Show all places</button>
    </div>
  );

  return (
    <div className={`explore show-${view}`}>
      <div className="explore-tools">
        <h1>Find a place that works for you</h1>
        <div className="search-row">
          <label className="search">
            <Icon name="search" size={22} />
            <span className="sr-only">Search places</span>
            <input type="search" placeholder="Search places" value={query} onChange={(e) => search(e.target.value)} />
          </label>
          <button type="button" className="filter-button" aria-haspopup="dialog" aria-label={active ? `Filters, ${active} on` : "Filters"} onClick={() => setFiltering(true)}>
            <Icon name="tune" size={26} />
            {active > 0 && <span className="filter-count" aria-hidden="true">{active}</span>}
          </button>
        </div>
        <div className="count-row">
          <p role="status">{shown.length.toLocaleString("en-US")} {shown.length === 1 ? "place" : "places"} near Burlington</p>
          <button type="button" className="view-switch" onClick={() => setView(view === "map" ? "list" : "map")}>
            <Icon name={view === "map" ? "list" : "map"} size={22} />
            {view === "map" ? "List" : "Map"}
          </button>
        </div>
      </div>

      <section className="explore-list" aria-label="List of places">
        {shown.length === 0 ? nothing : <PlaceList key={`${query}|${wantedKey}`} places={narrowed ? shown : [...standing, ...quiet]} />}
      </section>

      <section ref={mapArea} className="explore-map" aria-label="Map">
        <PlaceMap
          places={standing} quiet={quiet} narrowed={narrowed} fitKey={`${query.trim()}|${wantedKey}|${narrowed && listed}`}
          hint={listed === "failed" ? "Places from public maps couldn’t be loaded" : "Zoom in to see more places"}
          selectedId={selected?.id} onSelect={setSelectedId} onBackground={selected ? closeCard : undefined} describe={describe}
        />
        <div className="map-foot">
          <p className="map-credit">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://overturemaps.org">Overture Maps</a></p>
          <div aria-live="polite">
            {selected && <PlaceCard key={selected.id} place={selected} sharing={sameSpot(selected, shown)} onSelect={setSelectedId} onClose={closeCard} />}
            {shown.length === 0 && <div className="sheet place-card">{nothing}</div>}
          </div>
        </div>
      </section>

      <FilterSheet
        open={filtering} onClose={() => setFiltering(false)} count={shown.length}
        filters={filters} onFlip={(key) => setFilters((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key]))}
        hasNeeds={needs.length > 0} useNeeds={useNeeds} onUseNeeds={() => setUseNeeds(!useNeeds)} onClear={clearFilters}
      />
    </div>
  );
}
