"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { TownPicture } from "@/components/TownPicture";
import { lastSpot, metersFrom, useNearby } from "@/lib/listed";
import { isAnswered, openQuestions } from "@/lib/places";
import { QUESTIONS } from "@/lib/questions";
import { inRegion, regionOf } from "@/lib/regions";
import { useKnown, withPlaces } from "@/lib/store";

/** Places to check in a month. That many in one town lights its whole skyline. */
const GOAL = 25;

export default function Page() {
  const { places } = useKnown();
  const [spot] = useState(lastSpot);
  const { places: near, status } = useNearby(spot);
  const { name, skyline } = regionOf(spot);
  const checked = inRegion(places, spot).filter((p) => isAnswered(p.answers.step_free_entrance)).length;
  const restrooms = places.filter((p) => isAnswered(p.answers.accessible_restroom)).length;
  const close = [...near].sort((a, b) => metersFrom(spot, a) - metersFrom(spot, b));
  const help = withPlaces(places.filter((p) => metersFrom(spot, p) < 2000), close).filter((p) => openQuestions(p).length > 0);
  return (
    <div className="page">
      <title>Community | Place Compass</title>
      <h1>{name ?? "Around here"}</h1>
      <section className="town" aria-label="Progress">
        <TownPicture skyline={skyline} share={Math.min(1, checked / GOAL)} />
        <div>
          <strong className="big">{checked} {checked === 1 ? "place" : "places"} checked</strong>
          <p>More windows light up as places get checked {name ? `in ${name}` : "around here"}. To see another town, <Link href="/">move the map</Link> there.</p>
        </div>
      </section>
      <section className="goal">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/badges/restroom-scout.svg" alt="" width={76} height={76} />
        <div className="grow">
          <h2>This month’s goal: accessible restrooms</h2>
          <progress max={GOAL} value={Math.min(restrooms, GOAL)} aria-label="Places with an accessible restroom answer" />
          <p>{restrooms} of {GOAL} answered across New England</p>
        </div>
      </section>
      <div className="panel"><strong>Know your area well?</strong><p>Local leaders keep the answers in their town right.</p><Link href="/leaders">About local leaders</Link></div>
      <h2>You can help nearby</h2>
      {help.length === 0 ? <p>{status === "failed" ? "The places couldn’t be loaded. Please try again later." : "Loading places…"}</p> : (
        <ul className="plain cards">
          {help.slice(0, 5).map((p) => (
            <li key={p.id} className="card">
              <Pin place={p} />
              <div className="grow">
                <h3><Link href={`/add?place=${p.id}`} className="card-link">{p.name}</Link></h3>
                <p>{QUESTIONS.find((q) => q.key === openQuestions(p)[0])?.ask}</p>
              </div>
              <Icon name="next" size={22} />
            </li>
          ))}
        </ul>
      )}
      {help.length > 5 && <Link href="/add" className="button secondary">See more places</Link>}
    </div>
  );
}
