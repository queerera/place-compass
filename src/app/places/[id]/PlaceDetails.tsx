"use client";

import Link from "next/link";
import { AnswerRow } from "@/components/AnswerRow";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { SaveButton } from "@/components/SaveButton";
import { answerSummary } from "@/lib/places";
import { QUESTIONS } from "@/lib/questions";
import { useDevice } from "@/lib/store";

export function PlaceDetails({ id }: { id: string }) {
  const { places, needs } = useDevice();
  const place = places.find((p) => p.id === id);
  if (!place) return null;
  const unmet = QUESTIONS.filter((q) => needs.includes(q.key) && place.answers[q.key] !== "yes");

  return (
    <div className="page">
      <Link href="/" className="back"><Icon name="back" size={22} />All places</Link>
      <div className="card-head">
        <Pin place={place} size={64} />
        <div className="grow">
          <h1>{place.name}</h1>
          <p>{place.type}</p>
          <p className="quiet">{place.address}. {answerSummary(place)}.</p>
        </div>
        <SaveButton id={place.id} name={place.name} />
      </div>
      {needs.length > 0 && (
        <div className="panel">
          <strong>Meets {needs.length - unmet.length} of your {needs.length} needs</strong>
          {unmet.length > 0 && <p>Not confirmed: {unmet.map((q) => q.label.toLowerCase()).join(", ")}.</p>}
          <Link href="/needs">Change my needs</Link>
        </div>
      )}
      <h2>Answers</h2>
      <ul className="plain ruled">{QUESTIONS.map((q) => <AnswerRow key={q.key} label={q.label} value={place.answers[q.key]} />)}</ul>
      <Link href={`/add?place=${place.id}`} className="button">Add or fix answers</Link>
      <p className="quiet">Answers come from the community. They are not legal ADA findings.</p>
    </div>
  );
}
