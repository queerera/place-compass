"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LocationPicker, type Spot } from "@/components/LocationPicker";
import { asMember, Refused, useAccount } from "@/lib/account";
import { showDay } from "@/lib/dates";
import { READY, usePoints } from "@/lib/points";

export function Leaders() {
  const account = useAccount();
  const { points, reload } = usePoints();
  const open = points?.asked && !points.asked.decided;
  return (
    <div className="page">
      <h1>Local leaders</h1>
      <p>Local leaders are volunteers who know an area well and keep its answers right.</p>
      <h2>What they do</h2>
      <ul className="bullets">
        <li>Verify answers they checked themselves</li>
        <li>Look at notes from new members</li>
        <li>Handle reports about places in their area</li>
      </ul>
      <p>They never see who gave an answer. The role lasts a year, and can be renewed.</p>
      <h2>Who can be one</h2>
      <p>We look for people with about {READY.points} points and {READY.confirmed} verified answers. If you know your area well, you can also ask sooner.</p>
      <h2>How points work</h2>
      <ul className="bullets">
        <li>10 points for adding a place, or being the first to answer about one</li>
        <li>8 points for checking a place again after a year</li>
        <li>5 points for answering about a place that someone else answered about too</li>
        <li>3 points for a photo you share, or a report that led to a fix</li>
      </ul>
      <p>Unsure and No earn the same as Yes. Points for answers count once one of them is verified, or after two weeks. Points for photos count after two weeks.</p>
      {account.status === "out" && <><p>Sign in to see your points and to ask.</p><Link href="/sign-in?next=/leaders" className="button">Sign in or join</Link></>}
      {points && (
        <>
          <Progress points={points.points} confirmed={points.confirmed} />
          {points.leads ? <div className="panel"><p>You are the local leader for {points.leads.area}, until {showDay(points.leads.ends_on)}. Thank you!</p><Link href="/admin">Open your tools</Link></div>
            : open ? <p className="panel">You asked on {showDay(points.asked!.at.slice(0, 10))}. Come back to this page to see the answer.</p>
            : <>{points.asked?.decided && !points.asked.accepted && <p className="panel">We couldn’t say yes this time. You can ask again 30 days after the last answer, and everything you share still helps.</p>}<Ask done={reload} /></>}
        </>
      )}
    </div>
  );
}

export function Progress({ points, confirmed }: { points: number; confirmed: number }) {
  return (
    <div className="panel">
      <p><strong>{points} of {READY.points} points</strong></p>
      <progress max={READY.points} value={Math.min(points, READY.points)} aria-label="Points toward local leader" />
      <p><strong>{confirmed} of {READY.confirmed} verified answers</strong></p>
      <progress max={READY.confirmed} value={Math.min(confirmed, READY.confirmed)} aria-label="Verified answers toward local leader" />
    </div>
  );
}

const PROBLEMS: Record<string, string> = {
  already_done: "You asked less than 30 days ago. Please wait a little before asking again.",
  outside: "Place Compass only covers New England for now.",
  sign_in: "Please sign in again first.",
  blocked: "This account can’t do that right now.",
};

function Ask({ done }: { done: () => void }) {
  const [area, setArea] = useState("");
  const [about, setAbout] = useState("");
  const [spot, setSpot] = useState<Spot>();
  const [problem, setProblem] = useState<{ id: string; text: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (problem) document.getElementById(problem.id)?.focus(); }, [problem]);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setProblem(undefined);
    if (!area.trim()) return setProblem({ id: "lead-area", text: "Name the town or area." });
    if (!spot) return setProblem({ id: "lead-spot", text: "Move the map to the middle of the area." });
    if (!about.trim()) return setProblem({ id: "lead-about", text: "Tell us a little about how you know the area." });
    setBusy(true);
    try {
      await asMember("ask_to_lead", { area: area.trim(), about: about.trim(), lon: spot[0], lat: spot[1] });
      done();
    } catch (error) {
      setProblem({ id: "lead-send", text: (error instanceof Refused && PROBLEMS[error.said]) || "That couldn’t be sent. Please try again." });
      setBusy(false);
    }
  };
  const error = (id: string) => problem?.id === id && <p id={`${id}-error`} className="error">{problem.text}</p>;
  const field = (id: string) => ({ id, "aria-invalid": problem?.id === id || undefined, "aria-describedby": problem?.id === id ? `${id}-error` : undefined });
  return (
    <form className="act-form place-form" noValidate onSubmit={send}>
      <h2>Ask to be a local leader</h2>
      <div className="field"><label htmlFor="lead-area">Town or area</label><input {...field("lead-area")} maxLength={80} value={area} onChange={(e) => setArea(e.target.value)} />{error("lead-area")}</div>
      <div className="field" id="lead-spot" tabIndex={-1} role="group" aria-labelledby="lead-spot-label"><strong id="lead-spot-label">Middle of the area</strong><LocationPicker value={spot} onChange={setSpot} />{error("lead-spot")}</div>
      <div className="field">
        <label htmlFor="lead-about">How do you know the area?</label>
        <p className="quiet">Please leave out health details and other private things.</p>
        <textarea {...field("lead-about")} rows={4} maxLength={1000} value={about} onChange={(e) => setAbout(e.target.value)} />{error("lead-about")}
      </div>
      {error("lead-send")}
      <button id="lead-send" type="submit" className="button" aria-disabled={busy}>{busy ? "Sending…" : "Send"}</button>
    </form>
  );
}
