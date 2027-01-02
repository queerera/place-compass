"use client";

import { useEffect, useRef, useState } from "react";
import { authenticator, checkAuthenticator, startAuthenticator } from "@/lib/account";

const PROBLEMS = {
  code: "That code didn’t work. Codes change every 30 seconds, so type the newest one.",
  wait: "Too many tries. Please wait a few minutes.",
  failed: "That didn’t work. Check your connection and try again.",
  email: "That didn’t work. Please try again.",
};

/** Admins need a code from an authenticator app each time they sign in, so a stolen email account isn't enough. */
export function SecondStep({ done }: { done: () => void }) {
  const [state, setState] = useState<"loading" | "missing" | "ready" | "failed">("loading");
  const [fresh, setFresh] = useState<{ id: string; picture: string; secret: string }>();
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let gone = false;
    authenticator().then((now) => { if (!gone) setState(now); }, () => { if (!gone) setState("failed"); });
    return () => { gone = true; };
  }, []);
  useEffect(() => { if (problem && (fresh || state === "ready")) input.current?.focus(); }, [problem, fresh, state]);

  const start = async () => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try { setFresh(await startAuthenticator()); } catch { setProblem("The setup couldn’t start. Please try again, or sign out and in again first."); }
    setBusy(false);
  };
  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const digits = code.replace(/\D/g, "");
    if (digits.length !== 6) return setProblem("Type the 6 numbers from your authenticator app.");
    setBusy(true);
    setProblem("");
    const wrong = await checkAuthenticator(digits, fresh?.id).catch(() => "failed" as const);
    setBusy(false);
    if (wrong) return setProblem(PROBLEMS[wrong]);
    done();
  };

  if (state === "loading") return <div className="page"><h1>Admin</h1><p role="status">Loading…</p></div>;
  if (state === "failed") return <div className="page"><h1>Admin</h1><p role="alert">{PROBLEMS.failed}</p><button type="button" className="button" onClick={() => location.reload()}>Try again</button></div>;
  if (state === "missing" && !fresh) {
    return (
      <div className="page">
        <h1>Set up your second step</h1>
        <p>Admins can see and change a lot, so signing in takes two steps: the code we email you, and a code from an authenticator app on your phone.</p>
        <p>If you don’t have one yet, free apps include Google Authenticator and Microsoft Authenticator. Many password apps can do it too.</p>
        <p role="alert" className="error">{problem}</p>
        <button type="button" className="button" aria-disabled={busy} onClick={start}>{busy ? "One moment…" : "Set up my authenticator app"}</button>
      </div>
    );
  }
  return (
    <form className="page place-form" noValidate onSubmit={check}>
      <h1>{fresh ? "Add Place Compass to your app" : "Enter your second code"}</h1>
      {fresh && (
        <>
          <p>In your authenticator app, add an account and scan this picture.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="qr" src={fresh.picture} alt="QR code for your authenticator app. You can type the key below instead." width={220} height={220} />
          <p>On this phone, or can’t scan? Type this key into the app instead:</p>
          <p className="panel secret"><strong>{fresh.secret.match(/.{1,4}/g)?.join(" ")}</strong></p>
          <p className="quiet">Keep the key private. If you ever lose your phone, whoever runs the Place Compass database can reset this step.</p>
        </>
      )}
      <div className="field">
        <label htmlFor="second-code">6 numbers from your authenticator app</label>
        <input ref={input} id="second-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} aria-invalid={Boolean(problem) || undefined} aria-describedby="second-code-problem" />
        <p id="second-code-problem" role="alert" className="error">{problem}</p>
      </div>
      <button type="submit" className="button" aria-disabled={busy}>{busy ? "One moment…" : "Continue"}</button>
    </form>
  );
}
