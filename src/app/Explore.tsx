"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { PlaceMap, type View } from "@/components/PlaceMap";
import { PlaceList } from "@/components/PlaceList";
import { lastSpot, metersFrom, useNearby, usePlacesIn, useSearch } from "@/lib/listed";
import { useOsmPins } from "@/lib/osmFacts";
import { useAllPhotos } from "@/lib/photos";
import { describeOsm, hasAnswers, osmPin, OWN_ID, sameSpot, searchPlaces, shownAnswers, type Place } from "@/lib/places";
import { ANSWER_LABELS, CARD_QUESTIONS, type QuestionKey } from "@/lib/questions";
import { isEnriched, useKnown, withPlaces } from "@/lib/store";
import { FilterSheet } from "./FilterSheet";
import { PlaceCard } from "./PlaceCard";

const describe = (p: Place) =>
  hasAnswers(p) ? CARD_QUESTIONS.map((q) => `${q.label}: ${ANSWER_LABELS[p.answers[q.key] ?? "not_set"]}`).join(". ")
  : osmPin(p) ? `Not checked here. OpenStreetMap says: ${describeOsm(p.osm!)}` : "No answers yet";

export function Explore() {
  const { places, needs, prefs, shared } = useKnown();
  const photos = useAllPhotos();
  const { pins: osm, status: osmStatus } = useOsmPins();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<QuestionKey[]>([]);
  const [useNeeds, setUseNeeds] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [chosenView, setView] = useState<"map" | "list">();
  const view = chosenView ?? prefs.start;
  const [selectedId, setSelectedId] = useState<string>();
  const mapArea = useRef<HTMLElement>(null);
  const [looking, setLooking] = useState<View>(() => ({ middle: lastSpot() }));
  // A search or filter keeps measuring from where it began, although the map moves to show what it found.
  const [searchFrom, setSearchFrom] = useState(looking.middle);
  const settled = useRef(""); // The search whose card was already opened or closed.
  const search = (text: string) => {
    if (!query.trim()) setSearchFrom(looking.middle);
    if (!text.trim()) settled.current = "";
    setQuery(text);
  };

  const wanted = new Set([...filters, ...(useNeeds ? needs : [])]);
  const wantedKey = [...wanted].join(" ");
  const typed = query.trim().length >= 2 ? query.trim() : "";
  // Unknown places have no answers, so a filter only needs the places people or OpenStreetMap say something about.
  const found = useSearch(wantedKey ? "" : typed, searchFrom);
  const inView = usePlacesIn(typed || wantedKey ? undefined : looking.close);
  const nearby = useNearby(looking.middle);
  const status = wantedKey ? (osmStatus === "ready" ? shared : osmStatus) : typed ? found.status : inView.status === "failed" ? "failed" : nearby.status;
  const failed = status === "failed" || shared === "failed";
  const plain = useMemo(() => {
    if (wantedKey) {
      const known = places.map((p) => ({ ...p, osm: osm.get(p.id)?.osm }));
      const match = searchPlaces(withPlaces(known, [...osm.values()]), typed).filter((p) => { const says = shownAnswers(p); return wantedKey.split(" ").every((key) => says[key] === "yes"); });
      // Checked places first, and then the nearest.
      const away = new Map(match.map((p) => [p, metersFrom(searchFrom, p)]));
      return match.sort((a, b) => Number(!hasAnswers(a)) - Number(!hasAnswers(b)) || away.get(a)! - away.get(b)!);
    }
    if (typed) return withPlaces(searchPlaces(places, typed), found.places);
    const { middle } = looking;
    const away = new Map(withPlaces(places, inView.places, nearby.places).map((p) => [p, metersFrom(middle, p)]));
    return [...away.keys()].sort((a, b) => away.get(a)! - away.get(b)!);
  }, [places, typed, wantedKey, found.places, inView.places, nearby.places, looking, osm, searchFrom]);
  const shown = useMemo(() => plain.map((p) => { const says = osm.get(p.id)?.osm; return says ? { ...p, osm: says } : p; }), [plain, osm]);
  // The database's count has every public-map place, but not the ones added on this device.
  const total = typed && !wantedKey ? Math.max(shown.length, found.total + shown.filter((p) => OWN_ID.test(p.id)).length) : shown.length;
  // Places people have added something to stand out. The rest are small pins, left out of the group counts.
  const [standing, quiet] = useMemo(() => {
    const withPhotos = new Set(photos?.map((photo) => photo.placeId));
    const stands = (p: Place) => isEnriched(p, withPhotos);
    return [shown.filter(stands), shown.filter((p) => !stands(p))];
  }, [shown, photos]);
  const standingIds = useMemo(() => new Set(standing.map((p) => p.id)), [standing]);
  // Places OpenStreetMap has access facts for, all of New England, or only the matches of a search.
  const facts = useMemo(() => (typed || wantedKey ? quiet.filter((p) => p.osm) : [...osm.values()].filter((p) => !standingIds.has(p.id))), [typed, wantedKey, quiet, osm, standingIds]);
  const narrowed = Boolean(typed || wantedKey);
  const unchecked = wantedKey ? shown.filter((p) => osmPin(p)).length : 0;
  const selected = shown.find((p) => p.id === selectedId) ?? facts.find((p) => p.id === selectedId);
  const active = filters.length + (useNeeds && needs.length ? 1 : 0);

  // When a search leaves one place, open it, also if the places load after the typing.
  const onlyId = typed && status === "ready" && total === 1 && shown.length === 1 ? shown[0].id : undefined;
  useEffect(() => {
    if (!onlyId || settled.current === typed) return;
    settled.current = typed;
    setSelectedId(onlyId);
  }, [typed, onlyId]);
  const openFilters = () => {
    // The map moves with every box someone checks, so remember where they were.
    if (!narrowed) setSearchFrom(looking.middle);
    setFiltering(true);
  };
  const clearFilters = () => {
    setFilters([]);
    setUseNeeds(false);
  };
  const closeCard = () => {
    settled.current = typed;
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

  const notChecked = unchecked ? `. ${unchecked === total ? (total === 1 ? "Not" : "None") : `${unchecked.toLocaleString("en-US")} not`} checked here` : "";
  const many = `${total.toLocaleString("en-US")} ${total === 1 ? "place" : "places"}`;
  const count = status === "loading" && (typed || shown.length === 0) ? "Loading places…" : typed ? `${many} for “${typed}”${notChecked}` : wantedKey ? `${many} with what you need${notChecked}` : `${many} around here`;

  const nothing = (
    <div className="empty">
      <p>{wanted.size > 0 ? "No places match. Most places don’t have answers yet, so filters may hide places that would work for you." : "No places match your search."}</p>
      {failed && <p>Places from public maps couldn’t be loaded, so some may be missing.</p>}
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
          <button type="button" className="filter-button" aria-haspopup="dialog" aria-label={active ? `Filters, ${active} on` : "Filters"} onClick={openFilters}>
            <Icon name="tune" size={26} />
            {active > 0 && <span className="filter-count" aria-hidden="true">{active}</span>}
          </button>
        </div>
        <div className="count-row">
          <p role="status">{count}</p>
          <button type="button" className="view-switch" onClick={() => setView(view === "map" ? "list" : "map")}>
            <Icon name={view === "map" ? "list" : "map"} size={22} />
            {view === "map" ? "List" : "Map"}
          </button>
        </div>
      </div>

      <section className="explore-list" aria-label="List of places">
        {shown.length > 0 ? <PlaceList key={`${typed}|${wantedKey}`} places={shown} total={total} onMore={found.more} /> : status === "loading" ? <p>Loading places…</p> : nothing}
      </section>

      <section ref={mapArea} className="explore-map" aria-label="Map">
        <PlaceMap
          places={standing} facts={facts} quiet={quiet} narrowed={narrowed} from={searchFrom} fitKey={`${wantedKey ? typed : found.query}|${wantedKey && osmStatus !== "loading" ? wantedKey : ""}`}
          problem={failed ? "Places from public maps couldn’t be loaded" : undefined}
          selectedId={selected?.id} onView={setLooking} onSelect={setSelectedId} onBackground={selected ? closeCard : undefined} describe={describe}
        />
        <div className="map-foot">
          <p className="map-credit">© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://overturemaps.org">Overture Maps</a> · <Link href="/about#pins">What pins mean</Link></p>
          <div aria-live="polite">
            {selected && <PlaceCard key={selected.id} place={selected} sharing={sameSpot(selected, shown)} onSelect={setSelectedId} onClose={closeCard} />}
            {narrowed && shown.length === 0 && status !== "loading" && <div className="sheet place-card">{nothing}</div>}
          </div>
        </div>
      </section>

      <FilterSheet
        open={filtering} onClose={() => setFiltering(false)} count={total} unchecked={unchecked}
        filters={filters} onFlip={(key) => setFilters((now) => (now.includes(key) ? now.filter((k) => k !== key) : [...now, key]))}
        hasNeeds={needs.length > 0} useNeeds={useNeeds} onUseNeeds={() => setUseNeeds(!useNeeds)} onClear={clearFilters}
      />
    </div>
  );
}
