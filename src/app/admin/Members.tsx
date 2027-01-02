"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/Icon";
import { changeAdmin, problemOf, readAdmin, useAdmin, when, type LogLine, type Member, type SharedLine } from "@/lib/admin";
import { showDay, today } from "@/lib/dates";
import { removeFiles } from "@/lib/sharedPhotos";
import { Act, adminLink, Do, Empty, Load, LogList, Missing, Pager, PlaceLink, Tabs, useSay } from "./parts";

const LocationPicker = dynamic(() => import("@/components/LocationPicker").then((m) => m.LocationPicker), { ssr: false, loading: () => <p>Loading the map…</p> });
const KINDS = [{ value: "all", label: "Everyone" }, { value: "blocked", label: "Blocked" }, { value: "staff", label: "Team" }] as const;

function MemberLine({ member: m }: { member: Member }) {
  return (
    <>
      <p><Link className="tap-link" href={adminLink("member", m.id)}>{m.name}</Link> <Marks member={m} /></p>
      <p className="quiet">Joined {showDay(m.joined_at.slice(0, 10))}. {m.answers} {m.answers === 1 ? "answer or note" : "answers and notes"}, {m.places} {m.places === 1 ? "place" : "places"} added, {m.reports} {m.reports === 1 ? "report" : "reports"} sent{m.hidden > 0 && `, ${m.hidden} hidden`}.</p>
    </>
  );
}

function Marks({ member: m }: { member: Member }) {
  return (
    <>
      {m.role === "admin" && <span className="pill pill-0">Admin</span>}
      {m.role === "leader" && <span className="pill pill-2">Local leader, {m.area}</span>}
      {m.blocked && <span className="pill pill-1">Blocked</span>}
      {!m.trusted && !m.blocked && <span className="pill pill-3">New</span>}
    </>
  );
}

export function Members() {
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("all");
  const [page, setPage] = useState(0);
  const list = useAdmin<Member[]>("admin_members", { kind, page });
  return (
    <>
      <h1>Members</h1>
      <p>People are shown by number, not by email. If someone writes to us, find them by their address here.</p>
      <FindEmail />
      <Tabs label="Which members" value={kind} options={KINDS} onChange={(k) => { setKind(k); setPage(0); }} />
      <Load from={list}>{(members) => (
        <>
          {members.length === 0 ? <Empty>Nobody here.</Empty> : <ul className="plain lines">{members.map((m) => <li key={m.id}><MemberLine member={m} /></li>)}</ul>}
          <Pager page={page} full={members.length === 50} go={setPage} />
        </>
      )}</Load>
    </>
  );
}

function FindEmail() {
  const [email, setEmail] = useState("");
  const [answer, setAnswer] = useState<{ found?: Member | null; text?: string }>({});
  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setAnswer({ text: "Type an email address." });
    try {
      const found = await readAdmin<Member | null>("admin_find_email", { email: email.trim() });
      setAnswer(found ? { found } : { text: "No account uses that address." });
    } catch (error) {
      setAnswer({ text: problemOf(error) });
    }
  };
  return (
    <form className="panel place-form" noValidate onSubmit={find}>
      <div className="field">
        <label htmlFor="find-email">Find someone by email</label>
        <input id="find-email" type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setAnswer({}); }} aria-describedby="find-email-hint" />
        <p id="find-email-hint" className="quiet">Each search that finds someone is noted in the activity log, without the address.</p>
      </div>
      <button type="submit" className="button secondary small">Find</button>
      <div role="status">{answer.text}{answer.found && <MemberLine member={answer.found} />}</div>
    </form>
  );
}

function Shared({ list }: { list: SharedLine[] }) {
  if (!list.length) return <Empty>Nothing shared.</Empty>;
  return (
    <ul className="plain lines">
      {list.map((s) => <li key={s.place.id}><p><PlaceLink place={s.place} /></p><p className="quiet">{s.answers} {s.answers === 1 ? "answer or note" : "answers and notes"}{s.hidden > 0 && `, ${s.hidden} hidden`}. Last on {when(s.at)}.</p></li>)}
    </ul>
  );
}

const back = <Link href={adminLink("members")} className="back"><Icon name="back" size={22} />Members</Link>;

export function MemberPage({ id }: { id: string }) {
  const from = useAdmin<Member & { shared: SharedLine[]; log: LogLine[] }>("admin_member", { member: id });
  const [email, setEmail] = useState<string>();
  const [gone, setGone] = useState(false);
  const after = from.reload;
  if (gone) return <>{back}<h1>Account erased</h1><p>The account and everything it shared are gone.</p></>;
  return (
    <>
      {back}
      {!from.data && <h1>Member</h1>}
      <Load from={from}>{(m) => (
        <>
          <h1>{m.name}</h1>
          <MemberFacts member={m} />
          {email && <p className="panel">Email: <strong className="email">{email}</strong></p>}
          <div className="button-row start">
            {m.blocked
              ? <Act label="Unblock" reason="needed" done="Unblocked." after={after} help={<p>They can share again. Their next note or place waits for review first.</p>} run={(reason) => changeAdmin("admin_block", { member: id, blocked: false, reason })} />
              : m.role !== "admin" && <Act danger label="Block" confirm="Block them" reason="needed" done="Blocked. What they shared is still there, unless you hide it too." after={after}
                  help={<p>They can’t share anything anymore, also not with a new account on the same email. What they shared so far stays. They aren’t told why.</p>} run={(reason) => changeAdmin("admin_block", { member: id, blocked: true, reason })} />}
            {m.shared.length > 0 && <UndoWork who={{ member: id, trail: null }} after={after} />}
            <Act label="See their email" confirm="Show it" reason="needed" done="Their email shows on this page until you leave it." help={<p>Only look when you need to write to them. Looking is noted in the activity log.</p>}
              run={async (reason) => setEmail(await readAdmin<string>("admin_see_email", { member: id, reason }))} />
            {!m.blocked && <SetRole member={id} current={m.role} after={after} />}
            {m.role !== "admin" && <Erase member={m} after={() => setGone(true)} />}
          </div>
          <h2>What they shared</h2>
          <Shared list={m.shared} />
          <h2>What the team did</h2>
          <LogList list={m.log} after={after} />
        </>
      )}</Load>
    </>
  );
}

function MemberFacts({ member: m }: { member: Member }) {
  return (
    <>
      <p className="pills"><Marks member={m} /></p>
      <p>Joined {showDay(m.joined_at.slice(0, 10))}. {m.answers} {m.answers === 1 ? "answer or note" : "answers and notes"}, {m.places} {m.places === 1 ? "place" : "places"} added, {m.reports} {m.reports === 1 ? "report" : "reports"} sent{m.hidden > 0 && `, ${m.hidden} hidden`}.</p>
    </>
  );
}

function UndoWork({ who, after }: { who: { member: string | null; trail: string | null }; after: () => void }) {
  return (
    <Act danger label="Hide everything they shared" confirm="Hide it all" reason="needed" after={after}
      done={(total) => `Hidden: ${total} ${total === 1 ? "answer or note" : "answers and notes"}. You can undo this in the activity log.`}
      help={<p>All their answers, notes and photos are hidden, and places they added that nobody else has added to. Older answers from other people show again.</p>}
      run={(reason) => changeAdmin("admin_undo_work", { ...who, reason })} />
  );
}

/** What someone shared before they deleted their account. Kept together for 90 days. */
export function TrailPage({ id }: { id: string }) {
  const from = useAdmin<{ name: string; shared: SharedLine[] }>("admin_trail", { trail: id });
  return (
    <>
      {back}
      {!from.data && <h1>Deleted account</h1>}
      <Load from={from}>{(t) => (
        <>
          <h1>{t.name}</h1>
          <p>This account was deleted. For 90 days you can still hide what it shared. After that nothing ties the answers together.</p>
          {t.shared.length > 0 && <div className="button-row start"><UndoWork who={{ member: null, trail: id }} after={from.reload} /></div>}
          <h2>What they shared</h2>
          <Shared list={t.shared} />
        </>
      )}</Load>
    </>
  );
}

function Erase({ member, after }: { member: Member; after: () => void }) {
  const [typed, setTyped] = useState("");
  return (
    <Act danger label="Erase the account" confirm="Erase for good" reason="needed" done="Erased." after={after}
      help={<p><strong>This can’t be undone.</strong> It removes the account, its answers, notes, photos and reports, and places that only this person added to. Use it for privacy requests, and for children under 13.</p>}
      run={async (reason) => {
        if (typed.trim().toLowerCase() !== member.name.toLowerCase()) return new Missing(`Type “${member.name}” to confirm.`);
        const files = await changeAdmin<string[]>("admin_erase_member", { member: member.id, reason });
        await removeFiles(files ?? []);
      }}>
      <div className="field"><label htmlFor="erase-name">Type “{member.name}” to confirm</label><input id="erase-name" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
    </Act>
  );
}

const inAYear = () => { const [y, m, d] = today().split("-").map(Number); return `${y + 1}-${String(m).padStart(2, "0")}-${String(m === 2 && d === 29 ? 28 : d).padStart(2, "0")}`; };

interface Area { area: string; lon: number; lat: number; km?: number }

function SetRole({ member, current, start, label = "Change their role", after }: { member: string; current: Member["role"]; start?: Area; label?: string; after: () => void }) {
  const [role, setRole] = useState<"leader" | "admin" | "none" | "">(start ? "leader" : "");
  const [area, setArea] = useState(start?.area ?? "");
  const [spot, setSpot] = useState<[number, number] | undefined>(start && [start.lon, start.lat]);
  const [km, setKm] = useState(String(start?.km ?? 15));
  const [until, setUntil] = useState(inAYear());
  const choices: { value: "leader" | "admin" | "none"; label: string; help: string }[] = [
    { value: "leader", label: "Local leader", help: "Reviews notes, verifies answers and handles reports in one area. Never sees who shared what." },
    { value: "admin", label: "Admin", help: "Can do everything here, on every place and account. They need an authenticator app." },
    ...(current ? [{ value: "none" as const, label: "No role", help: "They stay a member." }] : []),
  ];
  const run = async () => {
    if (!role) return new Missing("Choose a role.");
    if (role !== "leader") return changeAdmin("admin_set_role", { member, role: role === "none" ? null : role });
    const size = Number(km);
    if (!area.trim()) return new Missing("Name the area, like Burlington.");
    if (!spot) return new Missing("Move the map to the middle of the area.");
    if (!(size > 0 && size <= 100)) return new Missing("The area can reach up to 100 kilometers.");
    if (!until) return new Missing("Choose when the role ends.");
    return changeAdmin("admin_set_role", { member, role, area: area.trim(), lon: spot[0], lat: spot[1], km: size, ends_on: until });
  };
  return (
    <Act label={label} confirm="Save" done="Saved." after={after} run={run}>
      <fieldset className="options">
        <legend>Role</legend>
        {choices.map((c) => (
          <label key={c.value} className="option"><input type="radio" name={`role-${member}`} checked={role === c.value} onChange={() => setRole(c.value)} /><span>{c.label}<br /><span className="quiet plain-weight">{c.help}</span></span></label>
        ))}
      </fieldset>
      {role === "leader" && (
        <>
          <div className="field"><label htmlFor="role-area">Name of the area</label><input id="role-area" maxLength={80} value={area} onChange={(e) => setArea(e.target.value)} /></div>
          <LocationPicker value={spot} onChange={setSpot} />
          <div className="field"><label htmlFor="role-km">How far it reaches from there, in kilometers</label><input id="role-km" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} /><p className="quiet">15 kilometers is about 9 miles.</p></div>
          <div className="field"><label htmlFor="role-until">Until</label><input id="role-until" type="date" min={today()} max={inAYear()} value={until} onChange={(e) => setUntil(e.target.value)} /><p className="quiet">The role ends by itself, so each year someone looks at it again.</p></div>
        </>
      )}
    </Act>
  );
}

interface Points { points: number; waiting: number; confirmed: number }
interface TeamData {
  staff: { id: string; name: string; role: "admin" | "leader"; area: string | null; lon: number | null; lat: number | null; km: number | null; since: string; ends_on: string | null }[];
  requests: ({ id: number; member: string; name: string; area: string; about: string; lon: number; lat: number; at: string } & Points)[];
  ready: (Member & Points)[];
}

export function Team() {
  const from = useAdmin<TeamData>("admin_team");
  const say = useSay();
  return (
    <>
      <h1>Team</h1>
      <Load from={from}>{({ staff, requests, ready }) => (
        <>
          <h2>Asking to be a local leader</h2>
          {requests.length === 0 && <Empty>Nobody is asking right now.</Empty>}
          <ul className="plain items">
            {requests.map((r) => (
              <li key={r.id} className="item">
                <h3><Link className="tap-link" href={adminLink("member", r.member)}>{r.name}</Link></h3>
                <p>For {r.area}. {r.points} points, {r.confirmed} confirmed {r.confirmed === 1 ? "answer" : "answers"}.</p>
                <p className="as-typed">“{r.about}”</p>
                <p className="quiet">Asked {when(r.at)}</p>
                <div className="button-row start">
                  <SetRole label="Accept" member={r.member} current={null} start={r} after={from.reload} />
                  <Do secondary label="Decline" done="Declined. They can ask again in 30 days." after={from.reload} run={() => changeAdmin("admin_decline_leader", { request: r.id })} />
                </div>
              </li>
            ))}
          </ul>
          <h2>Ready to be invited</h2>
          <p>Members with at least 200 points and 20 confirmed answers.</p>
          {ready.length === 0 ? <Empty>Nobody yet.</Empty> : <ul className="plain lines">{ready.map((m) => <li key={m.id}><p><Link className="tap-link" href={adminLink("member", m.id)}>{m.name}</Link></p><p className="quiet">{m.points} points, {m.confirmed} confirmed answers</p></li>)}</ul>}
          <h2>On the team</h2>
          <ul className="plain lines">
            {staff.map((s) => (
              <li key={s.id}>
                <p><Link className="tap-link" href={adminLink("member", s.id)}>{s.name}</Link> <span className={`pill ${s.role === "admin" ? "pill-0" : "pill-2"}`}>{s.role === "admin" ? "Admin" : "Local leader"}</span></p>
                {s.role === "leader" && <p>{s.area}, {s.km} kilometers around its middle</p>}
                <p className="quiet">Since {showDay(s.since.slice(0, 10))}{s.ends_on && `, ${s.ends_on < today() ? "ended" : "until"} ${showDay(s.ends_on)}`}</p>
                {s.role === "leader" && (
                  <div className="button-row start">
                    <SetRole label="Renew or change" member={s.id} current="leader" start={{ area: s.area ?? "", lon: s.lon ?? 0, lat: s.lat ?? 0, km: s.km ?? 15 }} after={from.reload} />
                    <Act label="End the role" confirm="End it" done="Ended." after={from.reload} help={<p>They stay a member, and can become a leader again later.</p>} run={() => changeAdmin("admin_set_role", { member: s.id, role: null })} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="quiet">To add an admin, open their member page. <button type="button" className="text-button" onClick={() => { from.reload(); say("Up to date."); }}>Check for changes</button></p>
        </>
      )}</Load>
    </>
  );
}
