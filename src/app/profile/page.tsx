"use client";

import { useState } from "react";
import { RESTROOM_KEYS, type QuestionKey } from "@/lib/questions";
import { clearDevice, useDevice } from "@/lib/store";

const BADGES: { file: string; name: string; how: string; earned?: (keys: QuestionKey[]) => boolean }[] = [
  { file: "first-place", name: "First Place", how: "Add your first place" },
  { file: "restroom-scout", name: "Restroom Scout", how: "Answer a restroom question", earned: (keys) => keys.some((k) => RESTROOM_KEYS.includes(k)) },
  { file: "fact-checker", name: "Fact Checker", how: "Confirm other people’s answers" },
  { file: "town-starter", name: "Town Starter", how: "Add the first places in a town" },
  { file: "fresh-eyes", name: "Fresh Eyes", how: "Re-check older answers" },
];

export default function Page() {
  const { answers } = useDevice();
  const [asking, setAsking] = useState(false);
  const [cleared, setCleared] = useState(false);
  const keys = Object.values(answers).flatMap((a) => Object.keys(a) as QuestionKey[]);
  const helped = Object.values(answers).filter((a) => Object.keys(a).length > 0).length;
  return (
    <div className="page">
      <title>Profile | Place Compass</title>
      <h1>Profile</h1>
      <dl className="totals">
        <div><dt>{keys.length === 1 ? "answer" : "answers"} given</dt><dd>{keys.length}</dd></div>
        <div><dt>{helped === 1 ? "place" : "places"} helped</dt><dd>{helped}</dd></div>
      </dl>
      <h2>Badges</h2>
      <ul className="plain badges">
        {BADGES.map(({ file, name, how, earned }) => {
          const has = earned?.(keys) ?? false;
          return (
            <li key={file}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/badges/${file}.svg`} alt="" width={86} height={86} className={has ? undefined : "locked"} />
              <strong>{name}</strong>
              <span>{how}</span>
              <span className="quiet">{has ? "Earned" : "Not yet"}</span>
            </li>
          );
        })}
      </ul>
      <h2>Your data</h2>
      <p>This test version has no accounts. Your answers, needs and saved places stay on this device.</p>
      {asking ? (
        <div className="panel" role="group" aria-label="Confirm clearing">
          <p>Clear your answers, needs and saved places? This can’t be undone.</p>
          <div className="button-row">
            <button type="button" className="button" onClick={() => { clearDevice(); setAsking(false); setCleared(true); }}>Clear everything</button>
            <button type="button" className="button secondary" autoFocus onClick={() => setAsking(false)}>Keep it</button>
          </div>
        </div>
      ) : (
        <button type="button" className="button secondary" onClick={() => { setAsking(true); setCleared(false); }}>Clear my data</button>
      )}
      <p role="status">{cleared ? "Your data was cleared." : ""}</p>
    </div>
  );
}
