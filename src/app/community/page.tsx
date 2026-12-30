"use client";

import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { TownPicture } from "@/components/TownPicture";
import { hasAnswers, isAnswered, openQuestions, TOWN } from "@/lib/places";
import { QUESTIONS } from "@/lib/questions";
import { useDevice } from "@/lib/store";

export default function Page() {
  // Public-map places join the town’s count once someone answers a question about them.
  const places = useDevice().places.filter((p) => !p.listed || hasAnswers(p));
  const checked = places.filter((p) => isAnswered(p.answers.step_free_entrance)).length;
  const restrooms = places.filter((p) => isAnswered(p.answers.accessible_restroom)).length;
  const help = places.filter((p) => openQuestions(p).length > 0);
  return (
    <div className="page">
      <title>Community | Place Compass</title>
      <h1>{TOWN}</h1>
      <section className="town" aria-label="Town progress">
        <TownPicture share={checked / places.length} />
        <div>
          <strong className="big">{checked} of {places.length} places checked</strong>
          <p>More windows light up as places get checked.</p>
        </div>
      </section>
      <section className="goal">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/badges/restroom-scout.svg" alt="" width={76} height={76} />
        <div className="grow">
          <h2>This month’s goal: accessible restrooms</h2>
          <progress max={places.length} value={restrooms} aria-label="Places with an accessible restroom answer" />
          <p>{restrooms} of {places.length} answered</p>
        </div>
      </section>
      <h2>You can help nearby</h2>
      {help.length === 0 ? <p>Every place has its answers. Thank you!</p> : (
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
      {help.length > 5 && <Link href="/add" className="button secondary">See all {help.length} places</Link>}
    </div>
  );
}
