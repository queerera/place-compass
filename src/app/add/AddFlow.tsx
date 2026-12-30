"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { PlaceList } from "@/components/PlaceList";
import { countAnswers, currentId, LISTED_ID, searchPlaces, type Place } from "@/lib/places";
import { useEveryPlace, useReady } from "@/lib/store";
import { PlaceForm } from "./PlaceForm";

export function AddFlow() {
  const { places, listed } = useEveryPlace();
  const ready = useReady();
  const params = useSearchParams();
  const wanted = currentId(params.get("place") ?? "");
  const place = places.find((p) => p.id === wanted);
  if (!ready) return null;
  if (!place && listed === "loading" && LISTED_ID.test(wanted)) return <div className="page"><h1>Loading…</h1></div>;
  if (place || params.has("new")) return <PlaceForm key={place?.id ?? "new"} place={place} places={places} />;
  return <ChoosePlace places={places} />;
}

function ChoosePlace({ places }: { places: Place[] }) {
  const [query, setQuery] = useState("");
  const list = searchPlaces(places, query).sort((a, b) => countAnswers(a) - countAnswers(b));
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
      <p role="status" className="quiet">{list.length === 0 ? "Not here yet. Use “Add a new place” above." : `${list.length.toLocaleString("en-US")} ${list.length === 1 ? "place" : "places"}, most answers needed first`}</p>
      <PlaceList key={query} places={list}>
        {(p) => <Link href={`/add?place=${p.id}`} className="tile-link">{countAnswers(p) ? "Update answers" : "Add answers"}<span className="sr-only"> for {p.name}</span></Link>}
      </PlaceList>
    </div>
  );
}
