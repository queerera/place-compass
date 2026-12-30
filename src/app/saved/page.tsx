"use client";

import Link from "next/link";
import { PlaceTile } from "@/components/PlaceTile";
import { useDevice } from "@/lib/store";

export default function Page() {
  const { places, saved, needs } = useDevice();
  const list = places.filter((p) => saved.includes(p.id));
  return (
    <div className="page">
      <title>Saved places | Place Compass</title>
      <h1>Saved places</h1>
      <p className="quiet">Kept on this device only.</p>
      {list.length === 0 ? (
        <div className="panel">
          <p>Nothing saved yet. Tap the bookmark on any place to keep it here.</p>
          <Link href="/">Find a place</Link>
        </div>
      ) : (
        <ul className="plain tiles">
          {list.map((p) => (
            <PlaceTile key={p.id} place={p}>
              {needs.length > 0 && <p><strong>Meets {needs.filter((k) => p.answers[k] === "yes").length} of your {needs.length} needs</strong></p>}
            </PlaceTile>
          ))}
        </ul>
      )}
    </div>
  );
}
