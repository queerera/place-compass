"use client";

import Link from "next/link";
import { useRef } from "react";
import { AnswerMark, AnswerRow } from "@/components/AnswerRow";
import { CategoryPills } from "@/components/CategoryPills";
import { DirectionsLink } from "@/components/DirectionsLink";
import { Icon } from "@/components/Icon";
import { PlaceArt } from "@/components/PlaceTile";
import { SaveButton } from "@/components/SaveButton";
import { useSwipeDown } from "@/components/useSwipeDown";
import { showDay } from "@/lib/dates";
import { useOsmFacts } from "@/lib/osmFacts";
import { answerSummary, categoriesOf, fullAddress, hasAnswers, lastVerified, type Place } from "@/lib/places";
import { ANSWER_LABELS, CARD_QUESTIONS } from "@/lib/questions";

/** The card over the map. The layout follows Queer Era's map card. */
export function PlaceCard({ place, sharing, onSelect, onClose }: { place: Place; sharing: Place[]; onSelect: (id: string) => void; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  useSwipeDown(card, onClose);
  const verified = lastVerified(place);
  const osm = useOsmFacts(place.id);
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
      {osm && (
        <div className="osm">
          <h3>From OpenStreetMap, not checked here</h3>
          <ul className="plain">{osm.facts.slice(0, 4).map(({ key, label, value }) => <li key={key} className="answer-row"><AnswerMark value={value} /><span className="grow">{label}</span><strong>{ANSWER_LABELS[value]}</strong></li>)}</ul>
          <p><Link href={`/places/${place.id}#osm-title`} className="tap">About these facts</Link></p>
        </div>
      )}
      {place.listed && !hasAnswers(place) && <p className="quiet">From public maps. It may have moved or closed.</p>}
      {sharing.length > 0 && (
        <div>
          <h3>Also at this spot</h3>
          <ul className="plain">{sharing.map((p) => <li key={p.id}><button type="button" className="text-button" onClick={() => onSelect(p.id)}>{p.name}</button></li>)}</ul>
        </div>
      )}
    </div>
  );
}
