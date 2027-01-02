"use client";

import { useState } from "react";
import { changeAdmin, problemOf, readAdmin, useAdmin, type LogLine, type PlaceLine } from "@/lib/admin";
import { today } from "@/lib/dates";
import { readExchange, type Incoming } from "@/lib/exchange";
import { Do, Load, LogList, useSay } from "./parts";

interface Match { ref: string; known: boolean; place: PlaceLine | null; meters: number | null }
type Found = Incoming & Match;
/** How many the database takes at a time. */
const ASK = 100;
const SEND = 200;

const parts = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
const places = (n: number) => `${n} ${n === 1 ? "place" : "places"}`;

/** Access facts to and from Queer Era, by file. The two databases never touch. */
export function Exchange() {
  const from = useAdmin<{ matches: number; log: LogLine[] }>("admin_exchange");
  const say = useSay();
  const [found, setFound] = useState<Found[]>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [left, setLeft] = useState("");
  const [busy, setBusy] = useState(false);

  const open = async (file?: File) => {
    if (!file || busy) return;
    setBusy(true);
    setFound(undefined);
    say("Reading the file and looking for the same places here…");
    try {
      let read;
      try { read = readExchange(await file.text()); } catch { say("That file couldn’t be read. It has to be the JSON file from Queer Era."); return; }
      const { places: given, left: out } = read;
      const matches = new Map<string, Match>();
      for (const some of parts(given, ASK)) (await readAdmin<Match[]>("admin_exchange_match", { given: some.map(({ ref, name, lon, lat }) => ({ ref, name, lon, lat })) })).forEach((m) => matches.set(m.ref, m));
      const both = given.flatMap((g) => { const m = matches.get(g.ref); return m?.place ? [{ ...g, ...m }] : []; });
      setFound(both);
      // Only the ones someone already looked at start ticked.
      setChosen(both.filter((f) => f.known).map((f) => f.ref));
      setLeft([
        given.length - both.length > 0 && `${places(given.length - both.length)} not found here`, out.nothing > 0 && `${out.nothing} without answers`, out.undated > 0 && `${out.undated} without a date`,
        out.outside > 0 && `${out.outside} outside New England`, out.unreadable > 0 && `${out.unreadable} that couldn’t be read`,
      ].filter(Boolean).join(", "));
      say(`${places(both.length)} found on both sides.`);
    } catch (error) {
      say(problemOf(error));
    } finally {
      setBusy(false);
    }
  };
  const bring = async () => {
    const given = (found ?? []).filter((f) => chosen.includes(f.ref)).map((f) => ({ ref: f.ref, place: f.place?.id, answers: f.answers }));
    let [spots, answers] = [0, 0];
    for (const some of parts(given, SEND)) {
      const done = await changeAdmin<{ places: number; answers: number }>("admin_exchange_import", { given: some });
      spots += done.places;
      answers += done.answers;
    }
    return { spots, answers };
  };
  const save = async () => {
    const file = await changeAdmin<unknown[]>("admin_exchange_export", {});
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(file, null, 1)], { type: "application/json" }));
    link.download = `place-compass-answers-${today()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  return (
    <>
      <h1>Queer Era exchange</h1>
      <p>Only access answers cross, as files, and only for places both sides have. Queer alignment, notes, names and anything about shelters never do.</p>
      <h2>Bring answers in</h2>
      <p>Choose the JSON file from Queer Era. You check every match before anything is saved. The public page says the answers come from another list, and never names Queer Era.</p>
      <label className="button secondary file">{busy ? "One moment…" : "Choose the file"}<input type="file" accept="application/json,.json" disabled={busy} onChange={(e) => { open(e.target.files?.[0]); e.target.value = ""; }} /></label>
      {found && (
        <>
          {left && <p className="quiet">Left out: {left}.</p>}
          {found.length > 0 && (
            <>
              <fieldset className="checks">
                <legend>Tick the ones that are the same place</legend>
                {found.map((f) => (
                  <label key={f.ref}>
                    <input type="checkbox" checked={chosen.includes(f.ref)} onChange={(e) => setChosen(e.target.checked ? [...chosen, f.ref] : chosen.filter((ref) => ref !== f.ref))} />
                    <span><strong>{f.name}</strong><br />Here: {f.place?.name}, {f.place?.address}<br /><span className="quiet">{f.known ? "Matched before" : `${f.meters} meters apart`}. {Object.keys(f.answers).length} {Object.keys(f.answers).length === 1 ? "answer" : "answers"}.</span></span>
                  </label>
                ))}
              </fieldset>
              <div className="button-row">
                <button type="button" className="button secondary small" onClick={() => setChosen(chosen.length === found.length ? [] : found.map((f) => f.ref))}>{chosen.length === found.length ? "Untick all" : "Tick all"}</button>
                {chosen.length > 0 && <Do label={`Bring in ${places(chosen.length)}`} done="Saved. You can undo it below." run={bring} after={() => { setFound(undefined); from.reload(); }} />}
              </div>
            </>
          )}
        </>
      )}
      <h2>Send answers out</h2>
      <p>The file holds verified answers for the places that were matched, except answers that came from Queer Era.</p>
      <Load from={from}>{(d) => (
        <>
          <p>{places(d.matches)} matched so far.</p>
          <div className="button-row start"><Do secondary label="Save the file" done="The file is in your downloads." run={save} after={from.reload} /></div>
          <h2>Earlier files</h2>
          <LogList list={d.log} after={from.reload} />
        </>
      )}</Load>
    </>
  );
}
