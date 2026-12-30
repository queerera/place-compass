"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { PlaceList } from "@/components/PlaceList";
import { countAnswers, currentId, OWN_ID, searchPlaces } from "@/lib/places";
import { lastSpot, metersFrom, useNearby, useSearch } from "@/lib/listed";
import { useAccount } from "@/lib/account";
import { useKnown, usePlace, useReady, withPlaces } from "@/lib/store";
import { PlaceForm } from "./PlaceForm";

export function AddFlow() {
  const ready = useReady();
  const params = useSearchParams();
  const wanted = currentId(params.get("place") ?? "");
  const { places, place, status, shared } = usePlace(wanted);
  const account = useAccount();
  if (!ready) return null;
  // The form starts from the shared answers, so it waits for them.
  const waiting = wanted && !OWN_ID.test(wanted) && (shared === "loading" || (!place && status === "loading"));
  if (account.status === "loading" || waiting) return <div className="page"><h1>Loading…</h1></div>;
  if (place || params.has("new")) return <PlaceForm key={place?.id ?? "new"} place={place} places={places} />;
  return <ChoosePlace />;
}

function ChoosePlace() {
  const { places } = useKnown();
  const [query, setQuery] = useState("");
  const [spot] = useState(lastSpot);
  const near = useNearby(spot);
  const found = useSearch(query, spot);
  const searching = found.query !== "" || query.trim().length >= 2;
  const mine = searching ? searchPlaces(places, query) : places.filter((p) => metersFrom(spot, p) < 2000);
  const list = withPlaces(mine, searching ? found.places : [...near.places].sort((a, b) => metersFrom(spot, a) - metersFrom(spot, b)));
  const total = searching ? Math.max(list.length, found.total + mine.filter((p) => OWN_ID.test(p.id)).length) : list.length;
  const status = searching ? found.status : near.status;
  return (
    <div className="page">
      <h1>Add or update a place</h1>
      <Link href="/add?new=1" className="button"><Icon name="plus" />Add a new place</Link>
      <h2>Update a place that’s already here</h2>
      <label className="search">
        <Icon name="search" size={22} />
        <span className="sr-only">Search for the place</span>
        <input type="search" placeholder="Search for the place" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <p role="status" className="quiet">
        {status === "failed" ? "Places couldn’t be loaded, so some may be missing."
          : list.length === 0 ? (status === "loading" ? "Looking…" : "Not here yet. Use “Add a new place” above.")
          : searching ? `${total.toLocaleString("en-US")} ${total === 1 ? "place matches" : "places match"}` : "Places near where you last looked on the map"}
      </p>
      <PlaceList key={query} places={list} total={total} onMore={found.more}>
        {(p) => <Link href={`/add?place=${p.id}`} className="tile-link">{countAnswers(p) ? "Update answers" : "Add answers"}<span className="sr-only"> for {p.name}</span></Link>}
      </PlaceList>
    </div>
  );
}
