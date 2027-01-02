"use client";

import { GoTrueClient, type Session } from "@supabase/auth-js";
import { useSyncExternalStore } from "react";
import { KEY, setHeld, SUPABASE, type Row } from "./listed";
import { parseCheck, record, text } from "./parse";
import type { Check } from "./places";

/** The date of the terms people agree to when they sign in. Change it when the terms change. */
const TERMS = "2026-12-30";
export const MIN_AGE = 13;

/** What this person has shared, from any device. Only they can load it. */
export interface Activity {
  added: string[];
  checks: Record<string, Check>;
  /** Places whose notes still wait for review. */
  waitingNotes: string[];
  /** Set for Queer Era's team and for local leaders. The database checks it again for everything they do. */
  role?: "admin" | "leader";
}
export interface Account { status: "loading" | "out" | "in"; email?: string; activity: Activity }

const NOTHING: Activity = { added: [], checks: {}, waitingNotes: [] };
const LOADING: Account = { status: "loading", activity: NOTHING };
let account = LOADING;
let client: GoTrueClient | undefined;
let person: string | undefined;
const listeners = new Set<() => void>();

function set(next: Account) {
  account = next;
  listeners.forEach((listener) => listener());
}

function changed(session: Session | null) {
  if (session && person === session.user.id) return; // Only a fresh pass for the same person.
  person = session?.user.id;
  if (!session) {
    setHeld([]);
    return set({ status: "out", activity: NOTHING });
  }
  set({ status: "in", email: session.user.email, activity: NOTHING });
  setTimeout(() => loadActivity().catch(() => {}), 0); // Not inside the sign-in library's own lock.
}

/** Signing in uses Supabase. It keeps the session in this browser's storage, not in a cookie. */
function auth(): GoTrueClient {
  if (!client) {
    client = new GoTrueClient({
      url: `${SUPABASE}/auth/v1`, headers: { apikey: KEY }, storageKey: "place-compass:session",
      persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
    });
    client.onAuthStateChange((_event, session) => changed(session));
  }
  return client;
}

/** The reasons the database gives for saying no. "failed" is everything else, such as no connection. */
const REASONS = ["sign_in", "blocked", "too_many", "too_long", "outside", "not_yours", "others_added", "no_place", "not_valid"] as const;
export type Reason = (typeof REASONS)[number] | "failed";
export class Refused extends Error {
  constructor(public reason: Reason, /** The database's own word for it. */ public said = reason as string) { super(reason); }
}
export const reasonOf = (error: unknown): Reason => (error instanceof Refused ? error.reason : "failed");

async function send(name: string, given: object): Promise<unknown> {
  const { data: { session } } = await auth().getSession();
  if (!session) throw new Refused("sign_in");
  const answer = await fetch(`${SUPABASE}/rest/v1/rpc/${name}`, {
    method: "POST", referrerPolicy: "no-referrer",
    headers: { apikey: KEY, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" }, body: JSON.stringify(given),
  });
  if (answer.ok) return answer.status === 204 ? undefined : answer.json();
  const said = record(await answer.json().catch(() => ({}))).message;
  throw new Refused(answer.status === 401 ? "sign_in" : REASONS.find((reason) => reason === said) ?? "failed", text(said));
}

const join = () => send("join_place_compass", { terms: TERMS });

/** Ask the database to do something as the person who is signed in. */
export async function asMember(name: string, given: object): Promise<unknown> {
  try {
    return await send(name, given);
  } catch (error) {
    if (reasonOf(error) !== "sign_in" || account.status !== "in") throw error;
    // The connection may have dropped just after signing in, before the account was finished.
    try {
      await join();
    } catch {
      await signOut(); // The account was deleted on another device.
      throw error;
    }
    return send(name, given);
  }
}

export async function loadActivity() {
  const who = person;
  const data = record(await send("my_activity", {}));
  if (who !== person) return;
  const checks = Object.fromEntries(Object.entries(record(data.checks)).map(([id, check]) => [id, parseCheck(check)]));
  const ids = (value: unknown) => (Array.isArray(value) ? value.filter((id) => typeof id === "string") : []);
  // Places that wait for review are missing from what everyone sees, so the person who added them gets them here.
  setHeld(Array.isArray(data.waiting) ? (data.waiting as Row[]) : []);
  set({ ...account, activity: { added: ids(data.added), checks, waitingNotes: ids(data.waiting_notes), role: data.role === "admin" || data.role === "leader" ? data.role : undefined } });
}

export type CodeProblem = "email" | "wait" | "code" | "failed";

export async function sendCode(email: string): Promise<CodeProblem | undefined> {
  const { error } = await auth().signInWithOtp({ email });
  if (!error) return undefined;
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit" || error.status === 429) return "wait";
  return error.code === "email_address_invalid" || error.code === "validation_failed" ? "email" : "failed";
}

export async function checkCode(email: string, token: string): Promise<CodeProblem | undefined> {
  const { error } = await auth().verifyOtp({ email, token, type: "email" });
  if (error) return error.status === 429 ? "wait" : error.code === "otp_expired" || error.status === 403 ? "code" : "failed";
  await join().catch(() => {}); // asMember tries again when it is needed.
  return undefined;
}

export async function signOut() {
  await auth().signOut({ scope: "local" }).catch(() => {});
}

export async function deleteAccount() {
  await send("delete_my_account", {});
  await signOut();
}

/* The second step for Queer Era's team: an authenticator app. */

/** A short-lived way in to the photo storage as this person. */
export const passOf = async () => (await auth().getSession()).data.session?.access_token;

export async function authenticator(): Promise<"ready" | "missing"> {
  const { data, error } = await auth().mfa.listFactors();
  if (error) throw error;
  return data.totp.some((factor) => factor.status === "verified") ? "ready" : "missing";
}

export async function startAuthenticator(): Promise<{ id: string; picture: string; secret: string }> {
  const { data: found } = await auth().mfa.listFactors();
  // One that was started and never finished would be in the way.
  for (const factor of found?.all.filter((f) => f.status !== "verified") ?? []) await auth().mfa.unenroll({ factorId: factor.id });
  const { data, error } = await auth().mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app", issuer: "Place Compass" });
  if (error) throw error;
  return { id: data.id, picture: data.totp.qr_code, secret: data.totp.secret };
}

export async function checkAuthenticator(code: string, id?: string): Promise<CodeProblem | undefined> {
  const factorId = id ?? (await auth().mfa.listFactors()).data?.totp.find((factor) => factor.status === "verified")?.id;
  if (!factorId) return "failed";
  const { error } = await auth().mfa.challengeAndVerify({ factorId, code });
  return error ? (error.status === 429 ? "wait" : error.code === "mfa_verification_failed" ? "code" : "failed") : undefined;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  auth();
  return () => { listeners.delete(listener); };
};
export const useAccount = () => useSyncExternalStore(subscribe, () => account, () => LOADING);
