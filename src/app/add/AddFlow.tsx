"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnswerMark, AnswerRow } from "@/components/AnswerRow";
import { Icon } from "@/components/Icon";
import { Pin } from "@/components/Pin";
import { openQuestions, type Place } from "@/lib/places";
import { ANSWERS, ANSWER_LABELS, QUESTIONS, type Answer, type QuestionKey } from "@/lib/questions";
import { saveAnswers, useDevice } from "@/lib/store";

export function AddFlow() {
  const { places } = useDevice();
  const id = useSearchParams().get("place");
  const place = places.find((p) => p.id === id);
  return place ? <QuickCheck key={place.id} place={place} /> : <ChoosePlace places={places} />;
}

function ChoosePlace({ places }: { places: Place[] }) {
  const [query, setQuery] = useState("");
  const text = query.trim().toLowerCase();
  const list = places
    .filter((p) => `${p.name} ${p.type}`.toLowerCase().includes(text))
    .sort((a, b) => openQuestions(b).length - openQuestions(a).length);
  return (
    <div className="page">
      <h1>Add or update a place</h1>
      <label className="search">
        <Icon name="search" size={22} />
        <span className="sr-only">Search for the place</span>
        <input type="search" placeholder="Search for the place" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <p role="status" className="quiet">{list.length} {list.length === 1 ? "place" : "places"}, most answers needed first</p>
      <ul className="plain cards">
        {list.map((p) => {
          const open = openQuestions(p).length;
          return (
            <li key={p.id} className="card">
              <Pin place={p} />
              <div className="grow">
                <h2><Link href={`/add?place=${p.id}`} className="card-link">{p.name}</Link></h2>
                <p>{open ? `${open} ${open === 1 ? "answer" : "answers"} needed` : "All answered. Still right?"}</p>
              </div>
              <Icon name="next" size={22} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function QuickCheck({ place }: { place: Place }) {
  const [step, setStep] = useState(0);
  const [given, setGiven] = useState<Partial<Record<QuestionKey, Answer>>>({});
  const [done, setDone] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  // Each step replaces the last, so move focus for keyboard and screen reader users.
  useEffect(() => {
    if (moved.current) heading.current?.focus();
  }, [step, done]);

  const go = (next: number) => {
    moved.current = true;
    setStep(next);
  };

  if (done) {
    return (
      <div className="page">
        <h1 ref={heading} tabIndex={-1}>Thank you</h1>
        <p>Your answers for {place.name} are saved on this device. They aren’t shared yet, because this is a test version.</p>
        <div className="button-row">
          <Link href={`/places/${place.id}`} className="button">See {place.name}</Link>
          <Link href="/add" className="button secondary">Check another place</Link>
        </div>
      </div>
    );
  }

  if (step === QUESTIONS.length) {
    const count = Object.keys(given).length;
    return (
      <div className="page">
        <h1 ref={heading} tabIndex={-1}>Check your answers</h1>
        <ul className="plain ruled">
          {QUESTIONS.map((q) => <AnswerRow key={q.key} label={q.label} value={given[q.key] ?? place.answers[q.key]} />)}
        </ul>
        {count === 0 && <p>You skipped every question, so there is nothing to save.</p>}
        <div className="button-row">
          {count > 0 && (
            <button type="button" className="button" onClick={() => { saveAnswers(place.id, given); moved.current = true; setDone(true); }}>Save answers</button>
          )}
          <button type="button" className="button secondary" onClick={() => go(step - 1)}>Go back</button>
        </div>
      </div>
    );
  }

  const question = QUESTIONS[step];
  const value = given[question.key];
  return (
    <div className="page">
      <Link href="/add" className="back"><Icon name="back" size={22} />Choose another place</Link>
      <p><strong>{place.name}</strong><br />Question {step + 1} of {QUESTIONS.length}</p>
      <h1 ref={heading} tabIndex={-1} id="question">{question.ask}</h1>
      <p id="help">{question.help}</p>
      <div role="radiogroup" aria-labelledby="question" aria-describedby="help" className="options">
        {ANSWERS.map((a) => (
          <label key={`${question.key}-${a}`} className="option">
            <input type="radio" name={question.key} checked={value === a} onChange={() => setGiven({ ...given, [question.key]: a })} />
            <AnswerMark value={a} size={30} />
            {ANSWER_LABELS[a]}
          </label>
        ))}
      </div>
      <div className="button-row">
        <button type="button" className="button" onClick={() => go(step + 1)}>{value ? "Next" : "Skip"}</button>
        {step > 0 && <button type="button" className="button secondary" onClick={() => go(step - 1)}>Go back</button>}
      </div>
    </div>
  );
}
