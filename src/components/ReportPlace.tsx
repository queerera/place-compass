"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { asMember, reasonOf, useAccount } from "@/lib/account";
import { SHARE_PROBLEMS } from "@/lib/share";

/** The values are fixed in the database too. */
const REASONS = [
  { value: "closed", label: "It has closed for good" },
  { value: "moved", label: "It moved, or the pin is in the wrong spot" },
  { value: "wrong_details", label: "The name, address or type is wrong" },
  { value: "duplicate", label: "It’s on the map twice" },
  { value: "private", label: "It’s a home or a place that should stay private" },
  { value: "harmful", label: "Something here is untrue, offensive or shares private information" },
  { value: "other", label: "Something else" },
];

/** The same values as for places, so both kinds are handled the same way. */
const PHOTO_REASONS = [
  { value: "private", label: "It shows a person, or something private" },
  { value: "harmful", label: "It’s offensive or harmful" },
  { value: "wrong_details", label: "It’s not a photo of this place" },
  { value: "other", label: "Something else" },
];

export function ReportPlace({ id, name }: { id: string; name: string }) {
  return <ReportForm at="report" title="Report closed or wrong" question={`What’s wrong with ${name}?`} reasons={REASONS} place={id} about={name}
    send={(reason, details) => asMember("report_place", { place: id, reason, details })} />;
}

export function ReportPhoto({ id, alt, place }: { id: string; alt: string; place: string }) {
  return <ReportForm at="report-photo" small title="Report this photo" question={`What’s wrong with the photo “${alt}”?`} reasons={PHOTO_REASONS} place={place} about="this photo"
    send={(reason, details) => asMember("report_photo", { photo: id, reason, details })} />;
}

interface Given { at: string; title: string; question: string; reasons: typeof REASONS; place: string; about: string; small?: boolean; send: (reason: string, details: string | null) => Promise<unknown> }

function ReportForm({ at, title: heading, question, reasons, place, about, small, send: report }: Given) {
  const account = useAccount();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [problem, setProblem] = useState<{ id: string; text: string }>();
  const [state, setState] = useState<"" | "sending" | "sent">("");
  const title = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => {
    if (open) title.current?.focus();
    else if (was.current) button.current?.focus();
    was.current = open;
  }, [open]);
  useEffect(() => { if (state === "sent") title.current?.focus(); }, [state]);
  useEffect(() => { if (problem) document.getElementById(problem.id)?.focus(); }, [problem]);

  if (!open) return <button ref={button} type="button" className={`button secondary${small ? " small" : ""}`} onClick={() => setOpen(true)}>{heading}</button>;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    setProblem(undefined);
    if (!reason) return setProblem({ id: `${at}-${reasons[0].value}`, text: "Choose what’s wrong." });
    if (reason === "other" && !details.trim()) return setProblem({ id: `${at}-details`, text: "Tell us what’s wrong." });
    setState("sending");
    try {
      await report(reason, details.trim() || null);
      setState("sent");
    } catch (error) {
      setState("");
      setProblem({ id: `${at}-send`, text: reasonOf(error) === "failed" ? "Your report couldn’t be sent. Please try again." : SHARE_PROBLEMS[reasonOf(error)].replace("to share it", "to send it") });
    }
  };
  const close = () => { setOpen(false); setState(""); setReason(""); setDetails(""); setProblem(undefined); };
  const error = (id: string) => problem?.id === id && <p id={`${id}-error`} className="error">{problem.text}</p>;

  if (state === "sent") {
    return (
      <div className="panel">
        <h2 ref={title} tabIndex={-1}>Thank you</h2>
        <p>Your report about {about} was sent to Queer Era. A person will look at it before anything changes.</p>
        <div className="button-row"><button type="button" className="button secondary" onClick={close}>Close</button></div>
      </div>
    );
  }
  if (account.status !== "in") {
    return (
      <div className="panel">
        <h2 ref={title} tabIndex={-1}>{heading}</h2>
        <p>Please sign in first, so we can tell real reports from spam.</p>
        <div className="button-row">
          <Link href={`/sign-in?next=/places/${place}`} className="button">Sign in</Link>
          <button type="button" className="button secondary" onClick={close}>Cancel</button>
        </div>
      </div>
    );
  }
  const first = `${at}-${reasons[0].value}`;
  return (
    <form className="panel report" noValidate onSubmit={send}>
      <h2 ref={title} tabIndex={-1}>{heading}</h2>
      <fieldset aria-describedby={problem?.id === first ? `${first}-error` : undefined}>
        <legend>{question}</legend>
        {reasons.map(({ value, label }) => (
          <label key={value} className="tick"><input type="radio" id={`${at}-${value}`} name={`${at}-reason`} checked={reason === value} onChange={() => setReason(value)} />{label}</label>
        ))}
        {error(first)}
      </fieldset>
      <div className="field">
        <label htmlFor={`${at}-details`}>Tell us more{reason === "other" ? " (required)" : " (optional)"}</label>
        <textarea id={`${at}-details`} rows={3} maxLength={1000} value={details} aria-describedby={`${at}-hint${problem?.id === `${at}-details` ? ` ${at}-details-error` : ""}`} onChange={(e) => setDetails(e.target.value)} />
        {error(`${at}-details`)}
        <p id={`${at}-hint`} className="quiet">Only Queer Era sees your report. Please don’t name other people.</p>
      </div>
      {error(`${at}-send`)}
      <div className="button-row">
        <button id={`${at}-send`} type="submit" className="button" aria-describedby={problem?.id === `${at}-send` ? `${at}-send-error` : undefined} aria-disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Send report"}</button>
        <button type="button" className="button secondary" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}
