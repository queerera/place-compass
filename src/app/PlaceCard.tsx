"use client";

import Link from "next/link";
import { useRef } from "react";
import { AnswerRow } from "@/components/AnswerRow";
import { CategoryPills } from "@/components/CategoryPills";
import { DirectionsLink } from "@/components/DirectionsLink";
import { Icon } from "@/components/Icon";
import { PlaceArt } from "@/components/PlaceTile";
import { SaveButton } from "@/components/SaveButton";
import { useSwipeDown } from "@/components/useSwipeDown";
import { showDay } from "@/lib/dates";
import { answerSummary, categoriesOf, fullAddress, hasAnswers, lastVerified, type Place } from "@/lib/places";
import { CARD_QUESTIONS } from "@/lib/questions";

/** The card over the map. The layout follows Queer Era's map card. */
export function PlaceCard({ place, onClose }: { place: Place; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useSwipeDown(card, onClose);
  const verified = lastVerified(place);
  return (
    <div ref={card} className="sheet place-card">
      <span className="grabber" aria-hidden="true" />
      <div className="card-head">
        <PlaceArt place={place} />
        <div className="grow">
          <h2>{place.name}</h2>
          <p className="quiet">{fullAddress(place)}</p>
          <CategoryPills categories={categoriesOf(place)} max={3} />
        </div>
        <SaveButton id={place.id} name={place.name} />
        <button type="button" className="icon-button" aria-label={`Close ${place.name}`} onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="card-links">
        <Link href={`/places/${place.id}`} className="button small">View details</Link>
        <DirectionsLink place={place} />
      </div>
      {place.own?.description && <p className="two-lines">{place.own.description}</p>}
      {hasAnswers(place) ? (
        <>
          <ul className="plain">{CARD_QUESTIONS.map((q) => <AnswerRow key={q.key} label={q.label} value={place.answers[q.key]} />)}</ul>
          <p className="quiet">{answerSummary(place)}{verified && `. Last verified ${showDay(verified)}.`}</p>
        </>
      ) : <p>No answers yet. <Link href={`/add?place=${place.id}`} className="tap">Add the first ones</Link></p>}
    </div>
  );
}
