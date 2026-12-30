"use client";

import Link from "next/link";
import { Pin } from "@/components/Pin";
import { SaveButton } from "@/components/SaveButton";
import { answerSummary } from "@/lib/places";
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
        <ul className="plain cards">
          {list.map((p) => (
            <li key={p.id} className="card">
              <Pin place={p} />
              <div className="grow">
                <h2><Link href={`/places/${p.id}`}>{p.name}</Link></h2>
                {needs.length > 0 && <p>Meets {needs.filter((k) => p.answers[k] === "yes").length} of your {needs.length} needs</p>}
                <p className="quiet">{answerSummary(p)}</p>
              </div>
              <SaveButton id={p.id} name={p.name} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
