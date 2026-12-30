"use client";

import Link from "next/link";
import { useRef } from "react";
import { AnswerRow } from "@/components/AnswerRow";
import { Icon } from "@/components/Icon";
import { SaveButton } from "@/components/SaveButton";
import { useSwipeDown } from "@/components/useSwipeDown";
import { hasAnswers, type Place } from "@/lib/places";
import { CARD_QUESTIONS } from "@/lib/questions";

export function PlaceCard({ place, onClose }: { place: Place; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useSwipeDown(card, onClose);
  return (
    <div ref={card} className="sheet place-card">
      <span className="grabber" aria-hidden="true" />
      <div className="card-head">
        <div className="grow">
          <h2>{place.name}</h2>
          <p className="quiet">{place.type}, {place.address}</p>
        </div>
        <SaveButton id={place.id} name={place.name} />
        <button type="button" className="icon-button" aria-label={`Close ${place.name}`} onClick={onClose}><Icon name="close" /></button>
      </div>
      {hasAnswers(place) ? (
        <>
          <ul className="plain">{CARD_QUESTIONS.map((q) => <AnswerRow key={q.key} label={q.label} value={place.answers[q.key]} />)}</ul>
          <Link href={`/places/${place.id}`} className="button">See all answers</Link>
        </>
      ) : (
        <>
          <p>No answers yet. Have you been here?</p>
          <Link href={`/add?place=${place.id}`} className="button">Add the first answers</Link>
        </>
      )}
    </div>
  );
}
