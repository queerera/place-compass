"use client";

import Link from "next/link";
import { useState } from "react";
import { AnswerRow } from "@/components/AnswerRow";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { PlaceMap } from "@/components/PlaceMap";
import { SaveButton } from "@/components/SaveButton";
import { ANSWER_LABELS, type QuestionKey } from "@/lib/questions";
import { hasAnswers, searchPlaces, type Place } from "@/lib/places";
import { useDevice } from "@/lib/store";

/** `short` must be part of `label`, so voice control users can say what they see. */
const FILTERS: { key: QuestionKey; label: string; short: string }[] = [
  { key: "step_free_entrance", label: "Step-free entrance", short: "Step-free" },
  { key: "accessible_restroom", label: "Accessible restroom", short: "Accessible" },
  { key: "all_gender_restrooms", label: "All-gender restroom", short: "All-gender" },
];

const describe = (p: Place) => FILTERS.map((f) => `${f.label}: ${ANSWER_LABELS[p.answers[f.key]]}`).join(". ");

export function Explore() {
  const { places, needs } = useDevice();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<QuestionKey[]>([]);
  const [useNeeds, setUseNeeds] = useState(false);
  const [view, setView] = useState<"map" | "list">("map");
  const [selectedId, setSelectedId] = useState("church-street");

  const wanted = new Set([...filters, ...(useNeeds ? needs : [])]);
  const shown = searchPlaces(places, query).filter((p) => [...wanted].every((key) => p.answers[key] === "yes"));
  const selected = shown.find((p) => p.id === selectedId) ?? shown[0];
  const flip = (key: QuestionKey) =>
    setFilters((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key]));

  const showAll = () => {
    setQuery("");
    setFilters([]);
    setUseNeeds(false);
  };
  const nothing = (
    <div className="empty">
      <p>{wanted.size > 0 ? "No places match. Most places don’t have answers yet, so filters may hide places that would work for you." : "No places match your search."}</p>
      <button type="button" className="button secondary" onClick={showAll}>Show all places</button>
    </div>
  );

  const filterChip = ({ key, label, short }: (typeof FILTERS)[number]) => (
    <button key={key} type="button" className="chip" aria-label={label} aria-pressed={filters.includes(key)} onClick={() => flip(key)}>
      {filters.includes(key) && <Icon name="check" size={18} />}
      {short}
    </button>
  );

  return (
    <div className={`explore show-${view}`}>
      <div className="explore-tools">
        <h1>Find a place that works for you</h1>
        <label className="search">
          <Icon name="search" size={22} />
          <span className="sr-only">Search places</span>
          <input type="search" placeholder="Search places" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="chips" role="group" aria-label="Show only places with">
          <Link href="/needs" className="chip"><Icon name="tune" size={20} />{needs.length ? "Edit my needs" : "Set my needs"}</Link>
          {filterChip(FILTERS[0])}
          <span className="chip-set"><strong aria-hidden="true">Restroom:</strong>{FILTERS.slice(1).map(filterChip)}</span>
          {needs.length > 0 && (
            <button type="button" className="chip" aria-pressed={useNeeds} onClick={() => setUseNeeds(!useNeeds)}>
              {useNeeds && <Icon name="check" size={18} />}
              Meets my needs
            </button>
          )}
        </div>
        <div className="count-row">
          <p role="status">{shown.length} popular {shown.length === 1 ? "place" : "places"} in Burlington</p>
          <button type="button" className="button secondary small view-switch" onClick={() => setView(view === "map" ? "list" : "map")}>
            <Icon name={view === "map" ? "list" : "map"} size={22} />
            {view === "map" ? "List" : "Map"}
          </button>
        </div>
      </div>

      <section className="explore-list" aria-label="List of places">
        {shown.length === 0 ? (
          nothing
        ) : (
          <ul className="plain">
            {shown.map((p) => (
              <li key={p.id} className="place-row">
                <Pin place={p} />
                <div className="grow">
                  <h2><Link href={`/places/${p.id}`}>{p.name}</Link></h2>
                  <p className="quiet">{p.type}, {p.address}</p>
                  {hasAnswers(p)
                    ? <ul className="plain">{FILTERS.map((f) => <AnswerRow key={f.key} label={f.label} value={p.answers[f.key]} />)}</ul>
                    : <p>No answers yet</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="explore-map" aria-label="Map">
        <PlaceMap places={shown} selectedId={selected?.id} onSelect={setSelectedId} describe={describe} />
        <div className="map-card" aria-live="polite">
          {selected ? (
            <>
              <div className="card-head">
                <div className="grow">
                  <h2>{selected.name}</h2>
                  <p className="quiet">{selected.type}, {selected.address}</p>
                </div>
                <SaveButton id={selected.id} name={selected.name} />
              </div>
              {hasAnswers(selected) ? (
                <>
                  <ul className="plain">{FILTERS.map((f) => <AnswerRow key={f.key} label={f.label} value={selected.answers[f.key]} />)}</ul>
                  <Link href={`/places/${selected.id}`} className="button">See all answers</Link>
                </>
              ) : (
                <>
                  <p>No answers yet. Have you been here?</p>
                  <Link href={`/add?place=${selected.id}`} className="button">Add the first answers</Link>
                </>
              )}
            </>
          ) : (
            nothing
          )}
        </div>
      </section>
    </div>
  );
}
