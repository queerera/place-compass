"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { checkCode, MIN_AGE, sendCode, useAccount, type CodeProblem } from "@/lib/account";

const PROBLEMS: Record<CodeProblem, string> = {
  email: "That email address didn’t work. Please check it.",
  wait: "Too many codes were sent. Please wait a few minutes and try again.",
  code: "That code didn’t work. Check it, or ask for a new one.",
  failed: "That didn’t work. Check your connection and try again.",
};
/** Seconds before another code can be sent. */
const PAUSE = 60;

/** Only pages of this app, so a link can't send someone elsewhere after signing in. */
const inside = (path: string | null) => (path && /^\/(?:[a-z0-9][a-z0-9?=/-]*)?$/i.test(path) ? path : "/profile");

export function SignIn() {
  const next = inside(useSearchParams().get("next"));
  const router = useRouter();
  const account = useAccount();
  const [email, setEmail] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<{ id: "email" | "agreed" | "code"; text: string }>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [pause, setPause] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (problem) document.getElementById(problem.id)?.focus(); }, [problem]);
  useEffect(() => { if (sent) title.current?.focus(); }, [sent]);
  useEffect(() => {
    if (!pause) return;
    const wait = setTimeout(() => setPause(pause - 1), 1000);
    return () => clearTimeout(wait);
  }, [pause]);

  const ask = async () => {
    setProblem(undefined);
    setMessage("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setProblem({ id: "email", text: "Type your email address, like name@example.com." });
    if (!agreed) return setProblem({ id: "agreed", text: `Tick the box to say you are ${MIN_AGE} or older and agree.` });
    setBusy(true);
    const wrong = await sendCode(email.trim()).catch(() => "failed" as const);
    setBusy(false);
    if (wrong) return setProblem({ id: sent ? "code" : "email", text: PROBLEMS[wrong] });
    setPause(PAUSE);
    if (sent) setMessage("A new code is on its way.");
    setSent(true);
  };
  const finish = async () => {
    setProblem(undefined);
    setMessage("");
    const digits = code.replace(/\D/g, "");
    if (digits.length < 6) return setProblem({ id: "code", text: "Type all the numbers from the email." });
    setBusy(true);
    const wrong = await checkCode(email.trim(), digits).catch(() => "failed" as const);
    setBusy(false);
    if (wrong) return setProblem({ id: "code", text: PROBLEMS[wrong] });
    router.replace(next);
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!busy) (sent ? finish : ask)();
  };
  const field = (id: "email" | "agreed" | "code", hint?: string) => ({
    id, "aria-invalid": problem?.id === id || undefined, "aria-describedby": [hint, problem?.id === id && `${id}-error`].filter(Boolean).join(" ") || undefined,
  });
  const error = (id: string) => problem?.id === id && <p id={`${id}-error`} className="error">{problem.text}</p>;

  if (account.status === "in" && !busy) {
    return (
      <div className="page">
        <h1>You’re signed in</h1>
        <p>You are signed in as {account.email}.</p>
        <Link href={next} className="button">Continue</Link>
      </div>
    );
  }
  return (
    <form className="page" noValidate onSubmit={submit}>
      <h1 ref={title} tabIndex={-1}>{sent ? "Check your email" : "Sign in or join"}</h1>
      {sent ? (
        <>
          <p>We sent a code to <strong>{email.trim()}</strong>. It can take a minute, and it may be in your spam folder.</p>
          <div className="field">
            <label htmlFor="code">Code from the email</label>
            <input {...field("code")} inputMode="numeric" autoComplete="one-time-code" maxLength={16} value={code} onChange={(e) => setCode(e.target.value)} />
            {error("code")}
          </div>
          <button type="submit" className="button" aria-disabled={busy}>{busy ? "One moment…" : "Sign in"}</button>
          <div className="button-row">
            <button type="button" className="button secondary" aria-disabled={busy || pause > 0} onClick={() => { if (!busy && !pause) ask(); }}>{pause ? "Send a new code in a minute" : "Send a new code"}</button>
            <button type="button" className="button secondary" onClick={() => { setSent(false); setCode(""); setProblem(undefined); setMessage(""); setPause(0); }}>Use another email</button>
          </div>
        </>
      ) : (
        <>
          <p>With an account, the answers you give help everyone. There’s no password: we email you a code.</p>
          <p className="quiet">You can look up places without an account. Your name and email are never shown with your answers.</p>
          <div className="field">
            <label htmlFor="email">Email address</label>
            <input {...field("email")} type="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} />
            {error("email")}
          </div>
          <label className="tick">
            <input type="checkbox" {...field("agreed")} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            I am {MIN_AGE} or older, and I agree to the terms and the privacy policy
          </label>
          {error("agreed")}
          <p className="quiet">Read the <Link href="/terms" target="_blank">terms</Link> and the <Link href="/privacy" target="_blank">privacy policy</Link>. They open in a new tab.</p>
          <button type="submit" className="button" aria-disabled={busy}>{busy ? "One moment…" : "Email me a code"}</button>
        </>
      )}
      <p role="status">{message}</p>
    </form>
  );
}
