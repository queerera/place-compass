"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { TownPicture } from "@/components/TownPicture";
import { isAnswered, openQuestions, TOWN } from "@/lib/places";
import { QUESTIONS } from "@/lib/questions";
import { useEveryPlace } from "@/lib/store";

/** Places to check in a month. */
const GOAL = 25;

export default function Page() {
  const { places, listed } = useEveryPlace();
  const checked = places.filter((p) => isAnswered(p.answers.step_free_entrance)).length;
  const restrooms = places.filter((p) => isAnswered(p.answers.accessible_restroom)).length;
  const help = places.filter((p) => openQuestions(p).length > 0);
  return (
    <div className="page">
      <title>Community | Place Compass</title>
      <h1>{TOWN}</h1>
      <section className="town" aria-label="Town progress">
        <TownPicture share={Math.min(1, checked / GOAL)} />
        <div>
          <strong className="big">{checked} {checked === 1 ? "place" : "places"} checked</strong>
          <p>More windows light up as places get checked.</p>
        </div>
      </section>
      <section className="goal">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/badges/restroom-scout.svg" alt="" width={76} height={76} />
        <div className="grow">
          <h2>This month’s goal: accessible restrooms</h2>
          <progress max={GOAL} value={Math.min(restrooms, GOAL)} aria-label="Places with an accessible restroom answer" />
          <p>{restrooms} of {GOAL} answered</p>
        </div>
      </section>
      <h2>You can help nearby</h2>
      {help.length === 0 ? <p>{listed === "failed" ? "The places couldn’t be loaded. Please try again later." : "Loading places…"}</p> : (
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
      {help.length > 5 && <Link href="/add" className="button secondary">See all {help.length.toLocaleString("en-US")} places</Link>}
    </div>
  );
}
