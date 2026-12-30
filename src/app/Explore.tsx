"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AnswerRow } from "@/components/AnswerRow";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { PlaceMap } from "@/components/PlaceMap";
import { hasAnswers, searchPlaces, type Place } from "@/lib/places";
import { ANSWER_LABELS, CARD_QUESTIONS, type QuestionKey } from "@/lib/questions";
import { useDevice } from "@/lib/store";
import { FilterSheet } from "./FilterSheet";
import { PlaceCard } from "./PlaceCard";

const describe = (p: Place) =>
  hasAnswers(p) ? CARD_QUESTIONS.map((q) => `${q.label}: ${ANSWER_LABELS[p.answers[q.key]]}`).join(". ") : "No answers yet";

export function Explore() {
  const { places, needs } = useDevice();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<QuestionKey[]>([]);
  const [useNeeds, setUseNeeds] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [view, setView] = useState<"map" | "list">("map");
  const [selectedId, setSelectedId] = useState<string>();
  const mapArea = useRef<HTMLElement>(null);

  const wanted = new Set([...filters, ...(useNeeds ? needs : [])]);
  const meets = (p: Place) => [...wanted].every((key) => p.answers[key] === "yes");
  const shown = searchPlaces(places, query).filter(meets);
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
          <p role="status">{shown.length} popular {shown.length === 1 ? "place" : "places"} in Burlington</p>
          <button type="button" className="view-switch" onClick={() => setView(view === "map" ? "list" : "map")}>
            <Icon name={view === "map" ? "list" : "map"} size={22} />
            {view === "map" ? "List" : "Map"}
          </button>
        </div>
      </div>

      <section className="explore-list" aria-label="List of places">
        {shown.length === 0 ? nothing : (
          <ul className="plain">
            {shown.map((p) => (
              <li key={p.id} className="place-row">
                <Pin place={p} />
                <div className="grow">
                  <h2><Link href={`/places/${p.id}`}>{p.name}</Link></h2>
                  <p className="quiet">{p.type}, {p.address}</p>
                  {hasAnswers(p)
                    ? <ul className="plain">{CARD_QUESTIONS.map((q) => <AnswerRow key={q.key} label={q.label} value={p.answers[q.key]} />)}</ul>
                    : <p>No answers yet</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section ref={mapArea} className="explore-map" aria-label="Map">
        <PlaceMap places={shown} selectedId={selected?.id} onSelect={setSelectedId} onBackground={selected ? closeCard : undefined} describe={describe} />
        <div className="map-foot">
          <p className="map-credit">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://overturemaps.org">Overture Maps</a></p>
          <div aria-live="polite">
            {selected && <PlaceCard key={selected.id} place={selected} onClose={closeCard} />}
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
