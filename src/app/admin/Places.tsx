"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { AnswerMark } from "@/components/AnswerRow";
import { HidePhoto, ReportedPhoto } from "./Photos";
import { changeAdmin, reasonLabel, useAdmin, when, type AdminPlace, type PlaceFacts, type PlaceLine } from "@/lib/admin";
import { showDay, today } from "@/lib/dates";
import { lastSpot, useSearch } from "@/lib/listed";
import { fullAddress } from "@/lib/places";
import { ANSWER_LABELS, type Answer } from "@/lib/questions";
import { CAPACITY, RUBRIC } from "@/lib/rubric";
import { CloseReport, Proposal, UseProposal } from "./Home";
import { Act, adminLink, By, Do, Empty, GivenList, Load, LogList, Missing, Pager, PlaceLink, Tabs, useIsAdmin } from "./parts";
import { Verify } from "./Review";

const LocationPicker = dynamic(() => import("@/components/LocationPicker").then((m) => m.LocationPicker), { ssr: false, loading: () => <p>Loading the map…</p> });

const ICONS: Record<string, string> = { cafe: "Café", food: "Food and drink", shop: "Shop or service", arts: "Arts", library: "Library", park: "Outdoors", clinic: "Health", community: "Community", transit: "Transit" };
const KINDS = [{ value: "waiting", label: "Waiting" }, { value: "hidden", label: "Hidden" }, { value: "closed", label: "Closed or merged" }, { value: "corrected", label: "Corrected" }] as const;

export function Places() {
  const admin = useIsAdmin();
  return (
    <>
      <h1>Places</h1>
      <FindPlace label="Find a place to check or fix" />
      {admin && <Changed />}
    </>
  );
}

/** Search every place that is on the map. Without onPick, each one opens its page. */
function FindPlace({ label, onPick }: { label: string; onPick?: (place: PlaceLine) => void }) {
  const [text, setText] = useState("");
  const found = useSearch(text, lastSpot());
  return (
    <div className="field">
      <label htmlFor="admin-search">{label}</label>
      <input id="admin-search" type="search" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      <p role="status" className="quiet">{text.trim().length < 2 ? "Type a name, address or town." : found.status === "loading" ? "Searching…" : found.status === "failed" ? "The search didn’t work. Try again." : `${found.total} found`}</p>
      {text.trim().length >= 2 && found.places.length > 0 && (
        <ul className="plain link-list">
          {found.places.slice(0, 20).map((p) => {
            const place = { id: p.id, name: p.name, address: fullAddress(p) };
            return <li key={p.id}>{onPick ? <button type="button" className="pick" onClick={() => onPick(place)}><strong>{p.name}</strong> <span className="quiet">{place.address}</span></button> : <PlaceLink place={place} />}</li>;
          })}
        </ul>
      )}
    </div>
  );
}

function Changed() {
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("hidden");
  const [page, setPage] = useState(0);
  const list = useAdmin<(PlaceLine & { at: string })[]>("admin_places", { kind, page });
  return (
    <>
      <h2>Places the team changed</h2>
      <Tabs label="Which places" value={kind} options={KINDS} onChange={(k) => { setKind(k); setPage(0); }} />
      <Load from={list}>{(places) => (
        <>
          {places.length === 0 ? <Empty>None.</Empty> : <ul className="plain lines">{places.map((p) => <li key={p.id}><p><PlaceLink place={p} /></p><p className="quiet">{when(p.at)}</p></li>)}</ul>}
          <Pager page={page} full={places.length === 50} go={setPage} />
        </>
      )}</Load>
    </>
  );
}

export function PlacePage({ id }: { id: string }) {
  const admin = useIsAdmin();
  const from = useAdmin<AdminPlace>("admin_place", { place: id });
  const after = from.reload;
  return (
    <>
      <Link href={adminLink("places")} className="back"><Icon name="back" size={22} />Places</Link>
      {!from.data && <h1>Place</h1>}
      <Load from={from}>{(p) => (
        <>
          <h1>{p.hidden ? p.original?.name ?? p.name : p.name}</h1>
          <p>{[p.address, p.town, p.state].filter(Boolean).join(", ")}{p.type && <><br /><span className="quiet">{p.type}</span></>}</p>
          <p className="pills">
            {p.hidden && <span className="pill pill-1">Hidden</span>}
            {p.held && <span className="pill pill-3">Waiting for review</span>}
            {p.merged_into ? <span className="pill pill-4">Merged into another place</span> : p.gone_on && <span className="pill pill-4">Closed {showDay(p.gone_on)}</span>}
          </p>
          {p.merged_into && <p><Link href={adminLink("place", p.merged_into)}>Open the place that stayed</Link></p>}
          {p.description && <p className="as-typed">{p.description}</p>}
          {p.added_by && <p className="quiet"><By who={p.added_by} before="Added by " /></p>}
          {!p.hidden && !p.held && <p><Link href={`/places/${p.id}`}>See the public page</Link></p>}
          {p.original && !p.hidden && <Original place={p} />}

          {p.reports.length > 0 && (
            <>
              <h2>Open reports</h2>
              <ul className="plain items">
                {p.reports.map((r) => (
                  <li key={r.id} className="item">
                    <p><strong>{r.proposal ? "Correction from a local leader" : reasonLabel(r)}</strong></p>
                    {r.photo && <ReportedPhoto photo={r.photo} />}
                    {r.details && <p className="as-typed">{r.details}</p>}
                    {r.proposal && <Proposal change={r.proposal} />}
                    <p className="quiet">Sent {when(r.at)}</p>
                    <div className="button-row start">{r.photo && !r.photo.hidden && <HidePhoto id={r.photo.id} after={after} />}{admin && r.proposal && <UseProposal report={{ ...r, place: { id: p.id } }} after={after} />}{(admin || !r.proposal) && <CloseReport id={r.id} after={after} />}</div>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2>Fix this place</h2>
          {p.hidden ? <p>This place is hidden. To show it again, undo that in its history below.</p> : (
            <div className="button-row start">
              {admin && p.held && <Do label="Approve this place" done="Approved. Everyone can see the place now." after={after} run={() => changeAdmin("admin_approve_place", { place: p.id })} />}
              <Correct place={p} after={after} />
              {admin && !p.gone_on && <ClosePlace id={p.id} after={after} />}
              {admin && !p.gone_on && !p.held && <Merge id={p.id} after={after} />}
              {admin && (
                <Act danger label="Hide this place" confirm="Hide it" reason="needed" done="Hidden. You can undo this below." after={after}
                  help={<p>It disappears from the map, the lists and search, with all its answers. Use this for homes, private places and places that don’t exist. For a place that closed, mark it closed instead.</p>}
                  run={(reason) => changeAdmin("admin_hide_place", { place: p.id, reason })} />
              )}
            </div>
          )}

          <h2>Answers</h2>
          <p>Verify what you saw yourself, or what the place confirmed. A newer, different answer takes the mark away again.</p>
          {RUBRIC.map((section) => (
            <details key={section.key} className="fold">
              <summary><span className="grow"><strong>{section.title}</strong><span>{section.items.filter((i) => (i.key === CAPACITY ? p.checks.capacity : p.checks.answers[i.key])).length} of {section.items.length} answered</span></span><Icon name="down" /></summary>
              <ul className="plain lines">
                {section.items.map((item) => {
                  const answer = p.checks.answers[item.key];
                  const capacity = item.key === CAPACITY ? p.checks.capacity : null;
                  const on = p.checks.dates[item.key];
                  const verified = p.checks.verified?.[item.key];
                  return (
                    <li key={item.key}>
                      <p className="value">{!capacity && <AnswerMark value={(answer as Answer) ?? "not_set"} size={22} />}<span>{item.label}: <strong>{capacity ?? ANSWER_LABELS[(answer as Answer) ?? "not_set"]}</strong></span></p>
                      {(on || verified) && <p className="quiet">{on && `Checked ${showDay(on)}.`}{verified && ` Verified ${showDay(verified)}.`}</p>}
                      {!p.hidden && !p.held && <Verify place={p.id} question={item.key} answer={answer} capacity={capacity} after={after} />}
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}

          <h2>What people gave</h2>
          {p.given.length ? <GivenList list={p.given} after={after} actions={(g) => g.question === "notes" && g.held && !p.held && <Do label="Approve this note" done="Approved. Everyone can see the note now." after={after} run={() => changeAdmin("admin_approve_note", { answer: g.id })} />} /> : <Empty>Nobody has answered anything here yet.</Empty>}
          {p.history && p.history.length > 0 && (
            <details className="fold"><summary><span className="grow"><strong>Earlier answers</strong><span>Changed or taken back in the last year</span></span><Icon name="down" /></summary><GivenList list={p.history} /></details>
          )}
          {p.log && <><h2>What the team did here</h2><LogList list={p.log} after={after} /></>}
        </>
      )}</Load>
    </>
  );
}

function Original({ place }: { place: AdminPlace }) {
  const was = place.original;
  const changed = (["name", "type", "address", "town"] as const).filter((key) => was?.[key] !== undefined && was[key] !== place[key]);
  if (!changed.length) return null;
  return <p className="quiet">Before the team’s corrections: {changed.map((key) => `${key} “${was?.[key] || "none"}”`).join(", ")}.</p>;
}

function Correct({ place, after }: { place: AdminPlace; after: () => void }) {
  const admin = useIsAdmin();
  const facts: PlaceFacts = { name: place.name, type: place.type ?? "", icon: place.icon, address: place.address ?? "", town: place.town ?? "", lon: place.lon, lat: place.lat };
  const [now, setNow] = useState(facts);
  const [moving, setMoving] = useState(false);
  const field = (key: "name" | "type" | "address" | "town", label: string, most: number) => (
    <div className="field"><label htmlFor={`correct-${key}`}>{label}</label><input id={`correct-${key}`} maxLength={most} value={now[key]} onChange={(e) => setNow({ ...now, [key]: e.target.value })} /></div>
  );
  const run = async (reason: string) => {
    if (!now.name.trim()) return new Missing("The name can’t be empty.");
    const change: Partial<PlaceFacts> = Object.fromEntries(Object.entries(now).filter(([key, value]) => value !== facts[key as keyof PlaceFacts] && (typeof value !== "string" || value.trim())));
    if (change.lon !== undefined || change.lat !== undefined) Object.assign(change, { lon: now.lon, lat: now.lat });
    if (!Object.keys(change).length) return new Missing("Nothing is different yet.");
    return changeAdmin<string>("admin_correct_place", { place: place.id, change, reason: reason || null });
  };
  return (
    <Act label={admin ? "Correct the details" : "Suggest a correction"} confirm={admin ? "Save the correction" : "Send it to an admin"} reason="optional" after={() => { setMoving(false); after(); }}
      done={(answer) => (answer === "suggested" ? "Sent. An admin will look at it." : "Corrected for everyone.")} run={run}>
      {field("name", "Name", 120)}
      {field("type", "Type of place", 200)}
      <div className="field"><label htmlFor="correct-icon">Symbol on the map</label><select id="correct-icon" value={now.icon} onChange={(e) => setNow({ ...now, icon: e.target.value })}>{Object.entries(ICONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      {field("address", "Street address", 200)}
      {field("town", "Town", 80)}
      {moving ? <LocationPicker value={[now.lon, now.lat]} onChange={([lon, lat]) => setNow((n) => ({ ...n, lon, lat }))} /> : <button type="button" className="text-button" onClick={() => setMoving(true)}>Move the pin</button>}
    </Act>
  );
}

function ClosePlace({ id, after }: { id: string; after: () => void }) {
  const [day, setDay] = useState(today());
  return (
    <Act label="Mark it closed" confirm="Mark it closed" reason="optional" done="Marked closed. You can undo this below." after={after}
      help={<p>It leaves the map, the lists and search. People with the link see that it has closed.</p>}
      run={async (reason) => (day ? changeAdmin("admin_close_place", { place: id, closed_on: day, reason: reason || null }) : new Missing("Choose the day it closed."))}>
      <div className="field"><label htmlFor="closed-on">Closed since</label><input id="closed-on" type="date" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /><p className="quiet">Your best guess is fine.</p></div>
    </Act>
  );
}

function Merge({ id, after }: { id: string; after: () => void }) {
  const [into, setInto] = useState<PlaceLine>();
  return (
    <Act label="Merge a repeated place" confirm="Merge them" reason="optional" done="Merged. You can undo this below." after={after}
      help={<p>Use this when a place is on the map twice. Its answers move to the one that stays, and links to this one lead there.</p>}
      run={async (reason) => (into ? changeAdmin("admin_merge_place", { place: id, into_place: into.id, reason: reason || null }) : new Missing("Find the place that should stay."))}>
      {into ? <div><p>The one that stays: <strong>{into.name}</strong>, {into.address}</p><button type="button" className="text-button" onClick={() => setInto(undefined)}>Choose another</button></div>
        : <FindPlace label="Which place should stay?" onPick={(place) => { if (place.id !== id) setInto(place); }} />}
    </Act>
  );
}
