"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { changeAdmin, labelOf, useAdmin, when, type ReviewLine, type WaitingPlace, type PlaceLine, type Who } from "@/lib/admin";
import { showDay } from "@/lib/dates";
import { ANSWERS, ANSWER_LABELS } from "@/lib/questions";
import { CAPACITY } from "@/lib/rubric";
import { Act, adminLink, By, Do, Empty, GivenList, HideAnswer, Load, Missing, Pager, PlaceLink, Tabs, useIsAdmin, Value } from "./parts";

const KINDS = [
  { value: "notes", label: "Notes" },
  { value: "places", label: "New places" },
  { value: "conflicts", label: "Disagreements" },
  { value: "old", label: "Over a year old" },
  { value: "unverified", label: "Not verified" },
] as const;
type Kind = (typeof KINDS)[number]["value"];

export function Review() {
  const admin = useIsAdmin();
  const router = useRouter();
  const asked = useSearchParams().get("kind");
  const kinds = KINDS.filter((k) => admin || k.value !== "places");
  const kind: Kind = kinds.find((k) => k.value === asked)?.value ?? "notes";
  return (
    <>
      <h1>Review</h1>
      <Tabs label="What to review" value={kind} options={kinds} onChange={(k) => router.replace(adminLink("review") + `&kind=${k}`, { scroll: false })} />
      {kind === "notes" || kind === "places" ? <Waiting kind={kind} /> : <Answers key={kind} kind={kind} />}
    </>
  );
}

interface WaitingNote { id: number; place: PlaceLine; note: string; on: string; at: string; by: Who | null }

function Waiting({ kind }: { kind: "notes" | "places" }) {
  const list = useAdmin<{ notes: WaitingNote[]; places: WaitingPlace[] }>("admin_waiting");
  return (
    <>
      <p>{kind === "notes" ? "The first note from each new member waits here. Once you approve one, their next notes show at once." : "The first place from each new member waits here. Once you approve one, their next places show at once."}</p>
      <Load from={list}>{({ notes, places }) => kind === "notes" ? (
        notes.length === 0 ? <Empty>No notes to review.</Empty> : (
          <ul className="plain items">
            {notes.map((n) => (
              <li key={n.id} className="item">
                <h2><PlaceLink place={n.place} /></h2>
                <p className="as-typed">“{n.note}”</p>
                <p className="quiet">Sent {when(n.at)}.<By who={n.by} /></p>
                <div className="button-row start">
                  <Do label="Approve" done="Approved. Everyone can see the note now." after={list.reload} run={() => changeAdmin("admin_approve_note", { answer: n.id })} />
                  <HideAnswer id={n.id} note after={list.reload} />
                </div>
              </li>
            ))}
          </ul>
        )
      ) : places.length === 0 ? <Empty>No new places to review.</Empty> : (
        <ul className="plain items">
          {places.map((p) => (
            <li key={p.id} className="item">
              <h2><PlaceLink place={p} /></h2>
              <p>{p.type}</p>
              {p.description && <p className="as-typed">{p.description}</p>}
              {p.website && <p className="quiet as-typed">Website: {p.website}</p>}
              {p.note && <p className="as-typed">Note: “{p.note}”</p>}
              <p className="quiet">Added {when(p.at)}.<By who={p.by} /></p>
              <div className="button-row start">
                <Do label="Approve" done="Approved. Everyone can see the place now." after={list.reload} run={() => changeAdmin("admin_approve_place", { place: p.id })} />
                <Act label="Don’t show it" confirm="Hide it" reason="needed" help={<p>Nobody will see this place. You can undo this in the activity log.</p>} done="Hidden." after={list.reload}
                  run={(reason) => changeAdmin("admin_hide_place", { place: p.id, reason })} />
              </div>
            </li>
          ))}
        </ul>
      )}</Load>
    </>
  );
}

const ABOUT = {
  conflicts: "People gave different answers to the same question. The newest one shows until someone verifies one.",
  old: "These were last checked more than a year ago. Verify the ones you can confirm.",
  unverified: "Nobody has confirmed these yet. An answer is verified when two people agree, or when you or a local leader confirms it.",
};

function Answers({ kind }: { kind: keyof typeof ABOUT }) {
  const [page, setPage] = useState(0);
  const list = useAdmin<ReviewLine[]>("admin_review", { kind, page });
  return (
    <>
      <p>{ABOUT[kind]}</p>
      <Load from={list}>{(lines) => (
        <>
          {lines.length === 0 && <Empty>Nothing to review here.</Empty>}
          <ul className="plain items">
            {lines.map((l) => (
              <li key={`${l.place.id} ${l.question}`} className="item">
                <h2><PlaceLink place={l.place} /></h2>
                <p>{labelOf(l.question)}: <Value {...l} /> <span className="quiet">checked {showDay(l.on)}</span></p>
                {kind === "conflicts" && l.given && <GivenList list={l.given} after={list.reload} />}
                <div className="button-row start"><Verify place={l.place.id} question={l.question} answer={l.answer} capacity={l.capacity} after={list.reload} /></div>
              </li>
            ))}
          </ul>
          <Pager page={page} full={lines.length === 50} go={setPage} />
        </>
      )}</Load>
    </>
  );
}

/** Confirm an answer as the team's own. It wins over what people gave before today. */
export function Verify({ place, question, answer, capacity, after }: { place: string; question: string; answer?: string | null; capacity?: number | null; after: () => void }) {
  const [value, setValue] = useState(question === CAPACITY ? (capacity ? String(capacity) : "") : answer && answer !== "unsure" ? answer : "");
  const name = `verify-${place}-${question}`;
  const run = async () => {
    if (question === CAPACITY) {
      const number = Number(value);
      if (!Number.isInteger(number) || number < 1) return new Missing("Type how many people fit, as a whole number.");
      return changeAdmin("admin_verify", { place, question, capacity: number });
    }
    return value ? changeAdmin("admin_verify", { place, question, answer: value }) : new Missing("Choose an answer.");
  };
  return (
    <Act label="Verify" confirm="Verify it" done="Verified." after={after} run={run} help={<p>{labelOf(question)}. Only verify what you saw yourself, or what the place confirmed.</p>}>
      {question === CAPACITY ? (
        <div className="field"><label htmlFor={name}>How many people fit</label><input id={name} inputMode="numeric" value={value} onChange={(e) => setValue(e.target.value)} /></div>
      ) : (
        <fieldset className="options">
          <legend>The right answer</legend>
          {ANSWERS.filter((a) => a !== "unsure").map((a) => <label key={a} className="option"><input type="radio" name={name} checked={value === a} onChange={() => setValue(a)} />{ANSWER_LABELS[a]}</label>)}
        </fieldset>
      )}
    </Act>
  );
}
