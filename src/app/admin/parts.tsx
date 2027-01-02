"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnswerMark } from "@/components/AnswerRow";
import { ACTIONS, changeAdmin, labelOf, problemOf, when, type Given, type Loaded, type LogLine, type PlaceLine, type Who } from "@/lib/admin";
import { showDay } from "@/lib/dates";
import { ANSWER_LABELS, type Answer } from "@/lib/questions";

/** Says what happened at the top of the screen, where it stays in view, and moves the focus there, because the button that did it is often gone. */
export const Say = createContext<(message: string) => void>(() => {});
export const useSay = () => useContext(Say);
export const Role = createContext<"admin" | "leader">("leader");
export const useIsAdmin = () => useContext(Role) === "admin";

export const adminLink = (view: string, id?: string) => `/admin?view=${view}${id ? `&id=${encodeURIComponent(id)}` : ""}`;

export function PlaceLink({ place }: { place: PlaceLine }) {
  return <><Link className="tap-link" href={adminLink("place", place.id)}>{place.name}</Link>{place.address && <span className="quiet"> {place.address}</span>}</>;
}

/** Who shared something. Local leaders never see this. */
export function By({ who, before = "By " }: { who?: Who | null; before?: string }) {
  if (!who) return null;
  return <> {before}{who.id ? <Link href={adminLink("member", who.id)}>{who.name}</Link> : who.trail ? <Link href={adminLink("trail", who.trail)}>{who.name}</Link> : who.name}.</>;
}

export function Value({ answer, capacity, note }: { answer?: string | null; capacity?: number | null; note?: string | null }) {
  if (note) return <span className="as-typed">“{note}”</span>;
  if (capacity) return <strong>{capacity}</strong>;
  return answer ? <span className="value"><AnswerMark value={answer as Answer} size={22} /><strong>{ANSWER_LABELS[answer as Answer] ?? answer}</strong></span> : null;
}

/** Waits for a list or a record, and says so when it can't be loaded. */
export function Load<T>({ from, children }: { from: Loaded<T>; children: (data: T) => ReactNode }) {
  if (from.data !== undefined) return <>{children(from.data)}</>;
  if (!from.problem) return <p role="status">Loading…</p>;
  return <div className="panel"><p role="alert">{from.problem}</p><button type="button" className="button secondary small" onClick={from.reload}>Try again</button></div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="panel">{children}</p>;
}

/** Newer and older pages of a long list. */
export function Pager({ page, full, go }: { page: number; full: boolean; go: (page: number) => void }) {
  if (!page && !full) return null;
  return (
    <div className="button-row">
      {page > 0 && <button type="button" className="button secondary small" onClick={() => go(page - 1)}>Previous page</button>}
      {full && <button type="button" className="button secondary small" onClick={() => go(page + 1)}>Next page</button>}
    </div>
  );
}

/** One choice out of a few, as tabs of the same list. */
export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void }) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

/** A button that does one thing at once. Everything done this way can be undone or changed again. */
export function Do({ label, run, done, after, secondary = false }: { label: string; run: () => Promise<unknown>; done: string; after?: () => void; secondary?: boolean }) {
  const say = useSay();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await run();
      say(done);
      after?.();
    } catch (error) {
      say(problemOf(error));
    }
    setBusy(false);
  };
  return <button type="button" className={`button small ${secondary ? "secondary" : ""}`} aria-disabled={busy} onClick={go}>{label}</button>;
}

/** A button that first opens a short form: what will happen, a reason, and anything else it needs. */
export function Act({ label, help, reason, hint, confirm = label, run, done, after, children, danger = false }: {
  label: string;
  help?: ReactNode;
  /** Whether to ask why, and whether that can be left out. */
  reason?: "needed" | "optional";
  hint?: string;
  confirm?: string;
  /** Gives back a text to stop and say what is missing. */
  run: (reason: string) => Promise<string | void | unknown>;
  done: string | ((answer: unknown) => string);
  after?: () => void;
  children?: ReactNode;
  danger?: boolean;
}) {
  const say = useSay();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState("");
  const [problem, setProblem] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) title.current?.focus();
    else if (was.current && document.activeElement === document.body) button.current?.focus();
    was.current = open;
  }, [open]);
  const close = () => { setOpen(false); setWhy(""); setProblem(""); };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (reason === "needed" && !why.trim()) { setProblem("Say why first. It goes in the activity log."); document.getElementById(`${id}-why`)?.focus(); return; }
    setBusy(true);
    setProblem("");
    try {
      const answer = await run(why.trim());
      if (answer instanceof Missing) setProblem(answer.text);
      else {
        close();
        say(typeof done === "string" ? done : done(answer));
        after?.();
      }
    } catch (error) {
      setProblem(problemOf(error));
    }
    setBusy(false);
  };
  if (!open) return <button ref={button} type="button" className={`button secondary small ${danger ? "danger" : ""}`} onClick={() => { say(""); setOpen(true); }}>{label}</button>;
  return (
    <form className="panel act place-form" noValidate onSubmit={send}>
      <h3 ref={title} tabIndex={-1}>{label}</h3>
      {help && <div className="act-help">{help}</div>}
      {children}
      {reason && (
        <div className="field">
          <label htmlFor={`${id}-why`}>{reason === "needed" ? "Why?" : "Why? (optional)"}</label>
          <textarea id={`${id}-why`} rows={2} maxLength={500} value={why} onChange={(e) => setWhy(e.target.value)} aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ""}`} aria-invalid={(reason === "needed" && problem && !why.trim()) || undefined} />
          <p id={`${id}-hint`} className="quiet">{hint ?? "Only the team sees this. Leave out names and private details."}</p>
        </div>
      )}
      <p id={`${id}-problem`} role="alert" className="error">{problem}</p>
      <div className="button-row">
        <button type="submit" className={`button small ${danger ? "danger" : ""}`} aria-disabled={busy}>{busy ? "One moment…" : confirm}</button>
        <button type="button" className="button secondary small" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}
/** What an action gives back when something in its form is not filled in. */
export class Missing { constructor(public text: string) {} }

const day = (on: string) => showDay(on.slice(0, 10));

/** Answers people gave, with who and when, and a way to hide one. */
export function GivenList({ list, after, actions }: { list: Given[]; after?: () => void; actions?: (given: Given) => ReactNode }) {
  return (
    <ul className="plain lines">
      {list.map((g, i) => (
        <li key={g.id ?? i}>
          <p>
            {g.question && <>{labelOf(g.question)}: </>}<Value {...g} />
            {g.held && <span className="pill pill-3">Waiting for review</span>}
            {g.hidden && <span className="pill pill-1">Hidden</span>}
          </p>
          <p className="quiet">Checked {day(g.on)}.{g.imported ? " From Queer Era." : ""}<By who={g.by} /></p>
          {g.id !== undefined && !g.hidden && after && (
            <div className="button-row start">
              {actions?.(g)}
              <HideAnswer id={g.id} note={g.question === "notes"} after={after} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export function HideAnswer({ id, note, after }: { id: number; note?: boolean; after: () => void }) {
  return (
    <Act label={note ? "Hide this note" : "Hide this answer"} reason="needed" confirm="Hide it" done="Hidden. Admins can undo this in the activity log." after={after}
      help={<p>{note ? "Nobody else will see it, and this person’s next note waits for review." : "Nobody else will see it, and the next newest answer shows instead."}</p>}
      run={(reason) => changeAdmin("admin_hide_answer", { answer: id, reason })} />
  );
}

export function LogList({ list, after }: { list: LogLine[]; after: () => void }) {
  if (!list.length) return <Empty>Nothing yet.</Empty>;
  return (
    <ul className="plain lines">
      {list.map((line) => (
        <li key={line.id}>
          <p><strong>{ACTIONS[line.action] ?? line.action}</strong>{line.undone && <span className="pill pill-3">Undone</span>}</p>
          {line.place && <p><PlaceLink place={line.place} /></p>}
          {line.member?.id && <p><Link href={adminLink("member", line.member.id)}>{line.member.name}</Link></p>}
          {line.reason && <p className="as-typed">{line.action === "verified" ? labelOf(line.reason) : line.reason}</p>}
          <p className="quiet">{when(line.at)}, {line.actor}</p>
          {line.can_undo && (
            <Act label="Undo" reason="optional" confirm="Undo it" done="Undone." after={after}
              help={<p>This puts back what “{(ACTIONS[line.action] ?? line.action).toLowerCase()}” changed.</p>}
              run={(reason) => changeAdmin("admin_undo", { entry: line.id, reason: reason || null })} />
          )}
        </li>
      ))}
    </ul>
  );
}
