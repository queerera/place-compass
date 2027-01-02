"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { changeAdmin, OUTCOMES, reasonLabel, useAdmin, when, type Home as Counts, type LogLine, type PlaceFacts, type Report } from "@/lib/admin";
import { showDay } from "@/lib/dates";
import { HidePhoto, ReportedPhoto } from "./Photos";
import { Act, adminLink, By, Empty, Load, LogList, Missing, Pager, PlaceLink, Tabs, useIsAdmin } from "./parts";

export function Home() {
  const home = useAdmin<Counts>("admin_home");
  return (
    <>
      <h1>Admin</h1>
      <Load from={home}>{(d) => {
        /** Lists stop counting at one page. */
        const many = (n: number, most: number) => (n >= most ? `${most}+` : String(n));
        const todo = [
          { count: String(d.reports), on: d.reports, label: d.reports === 1 ? "open report" : "open reports", view: "reports" },
          { count: many(d.notes, 100), on: d.notes, label: d.notes === 1 ? "note to review" : "notes to review", view: "review" },
          { count: many(d.conflicts, 50), on: d.conflicts, label: d.conflicts === 1 ? "answer people disagree on" : "answers people disagree on", view: "review&kind=conflicts" },
          { count: many(d.old, 50), on: d.old, label: d.old === 1 ? "answer over a year old" : "answers over a year old", view: "review&kind=old" },
          ...(d.role === "admin" ? [
            { count: many(d.places, 100), on: d.places, label: d.places === 1 ? "new place to review" : "new places to review", view: "review&kind=places" },
            { count: String(d.requests), on: d.requests, label: d.requests === 1 ? "person asking to be a local leader" : "people asking to be local leaders", view: "team" },
          ] : []),
        ];
        return (
          <>
            {d.role === "leader" && <p className="panel">You are the local leader for {d.area}{d.ends_on && `, until ${showDay(d.ends_on)}`}. You can review notes, verify answers and handle reports there. Corrections you suggest go to an admin.</p>}
            {d.urgent > 0 && <p className="problems"><strong>{d.urgent === 1 ? "1 report is" : `${d.urgent} reports are`} about something harmful or private.</strong> Please look at {d.urgent === 1 ? "it" : "them"} first. <Link href={adminLink("reports")}>Open reports</Link></p>}
            <ul className="plain link-list todo">
              {todo.map((t) => <li key={t.view}><Link href={adminLink(t.view)}><strong className={t.on ? "count" : "count none"}>{t.count}</strong><span className="grow">{t.label}</span><Icon name="next" size={22} /></Link></li>)}
            </ul>
            {!todo.some((t) => t.on) && <p>Nothing needs you right now.</p>}
          </>
        );
      }}</Load>
    </>
  );
}

const FACTS: Partial<Record<keyof PlaceFacts, string>> = { name: "Name", type: "Type", icon: "Symbol", address: "Address", town: "Town", lon: "Longitude", lat: "Latitude" };

export function Reports() {
  const [done, setDone] = useState<"open" | "done">("open");
  const [page, setPage] = useState(0);
  const list = useAdmin<Report[]>("admin_reports", { done: done === "done", page });
  return (
    <>
      <h1>Reports</h1>
      <Tabs label="Which reports" value={done} options={[{ value: "open", label: "Open" }, { value: "done", label: "Closed" }]} onChange={(v) => { setDone(v); setPage(0); }} />
      <Load from={list}>{(reports) => (
        <>
          {reports.length === 0 && <Empty>{done === "open" ? "No open reports." : "No closed reports yet."}</Empty>}
          <ul className="plain items">{reports.map((r) => <li key={r.id} className="item"><ReportItem report={r} after={list.reload} /></li>)}</ul>
          <Pager page={page} full={reports.length === 50} go={setPage} />
        </>
      )}</Load>
    </>
  );
}

function ReportItem({ report: r, after }: { report: Report; after: () => void }) {
  const urgent = ["harmful", "private"].includes(r.reason);
  return (
    <>
      <h2><PlaceLink place={r.place} /></h2>
      <p><span className={`pill ${urgent ? "pill-1" : "pill-4"}`}>{r.proposal ? "Correction from a local leader" : reasonLabel(r)}</span></p>
      {r.photo && <ReportedPhoto photo={r.photo} />}
      {r.details && <p className="as-typed">{r.details}</p>}
      {r.proposal && <Proposal change={r.proposal} />}
      <p className="quiet">Sent {when(r.at)}.<By who={r.by} /></p>
      {r.handled_at ? (
        <p>{OUTCOMES.find((o) => o.value === r.outcome)?.label ?? r.outcome}{r.note && `: ${r.note}`} <span className="quiet">({when(r.handled_at)}{r.handled_by && `, ${r.handled_by.name}`})</span></p>
      ) : (
        <div className="button-row start">
          {r.photo && !r.photo.hidden && <HidePhoto id={r.photo.id} after={after} />}
          {r.proposal && <UseProposal report={r} after={after} />}
          <Link className="button secondary small" href={adminLink("place", r.place.id)}>Open the place</Link>
          <CloseReport id={r.id} after={after} />
        </div>
      )}
    </>
  );
}

export function Proposal({ change }: { change: Partial<PlaceFacts> }) {
  return <dl className="facts">{(Object.keys(FACTS) as (keyof PlaceFacts)[]).filter((key) => change[key] !== undefined).map((key) => <div key={key}><dt>{FACTS[key]}</dt><dd>{change[key]}</dd></div>)}</dl>;
}

export function UseProposal({ report, after }: { report: Pick<Report, "id" | "proposal"> & { place: { id: string } }; after: () => void }) {
  return (
    <Act label="Use this correction" confirm="Use it" done="Corrected, and the report is closed." after={after} help={<p>The place changes for everyone, and the report is closed.</p>}
      run={async () => {
        await changeAdmin("admin_correct_place", { place: report.place.id, change: report.proposal, reason: "A local leader suggested it" });
        await changeAdmin("admin_close_report", { report: report.id, outcome: "fixed", note: null });
      }} />
  );
}

export function CloseReport({ id, after }: { id: number; after: () => void }) {
  const admin = useIsAdmin();
  const [outcome, setOutcome] = useState("");
  return (
    <Act label="Close the report" confirm="Close it" reason="optional" hint="A note for the team. The person who sent the report isn’t told." after={() => { setOutcome(""); after(); }}
      done={admin ? "Report closed. You can undo this in the activity log." : "Report closed."}
      run={async (note) => (outcome ? changeAdmin("admin_close_report", { report: id, outcome, note: note || null }) : new Missing("Choose what you found."))}>
      <fieldset className="options">
        <legend>What did you find?</legend>
        {OUTCOMES.map((o) => <label key={o.value} className="option"><input type="radio" name={`outcome-${id}`} checked={outcome === o.value} onChange={() => setOutcome(o.value)} />{o.label}</label>)}
      </fieldset>
    </Act>
  );
}

export function Activity() {
  const [page, setPage] = useState(0);
  const log = useAdmin<LogLine[]>("admin_activity", { page });
  return (
    <>
      <h1>Activity log</h1>
      <p>Everything admins and local leaders do here is kept, with who did it. Most of it can be undone.</p>
      <Load from={log}>{(lines) => <><LogList list={lines} after={log.reload} /><Pager page={page} full={lines.length === 50} go={setPage} /></>}</Load>
    </>
  );
}
