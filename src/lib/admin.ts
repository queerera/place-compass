"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { asMember, Refused } from "./account";
import { reloadShared } from "./listed";
import { RUBRIC } from "./rubric";

/* The admin area's calls to the database. The database decides who may do what; nothing here does. */

export interface PlaceLine { id: string; name: string; address: string }
export interface Who { id?: string; trail?: string; name: string }
export interface Given { id: number; question: string; answer: string | null; capacity: number | null; note?: string | null; on: string; at: string; held?: boolean; hidden?: boolean; imported: boolean; by: Who | null }
export interface LogLine { id: number; at: string; action: string; reason: string | null; undone: boolean; can_undo: boolean; actor: string; place?: PlaceLine | null; member?: Who | null }
export interface Report {
  id: number; place: PlaceLine; reason: string; details: string | null; at: string; proposal: Partial<PlaceFacts> | null;
  /** The photo it is about, when it is about one. */
  photo?: Pick<AdminPhoto, "id" | "alt" | "credit" | "hidden"> | null;
  handled_at: string | null; outcome: string | null; note: string | null; by: Who | null; handled_by: Who | null;
}
export interface PlaceFacts { name: string; type: string; icon: string; address: string; town: string; lon: number; lat: number }
export interface AdminPlace extends PlaceFacts {
  id: string; state: string; description: string | null; website: string | null; held: boolean; hidden: boolean; gone_on: string | null; merged_into: string | null;
  original: Partial<PlaceFacts> | null; notes: string | null; added_by: Who | null;
  checks: { answers: Record<string, string>; dates: Record<string, string>; verified: Record<string, string>; capacity: number | null };
  given: Given[]; history: Given[] | null; reports: Pick<Report, "id" | "reason" | "details" | "at" | "proposal" | "photo">[]; log: LogLine[] | null;
}
export interface Member extends Who { id: string; joined_at: string; blocked: boolean; trusted: boolean; role: "admin" | "leader" | null; area: string | null; answers: number; hidden: number; places: number; reports: number }
export interface SharedLine { place: PlaceLine; at: string; answers: number; hidden: number }
export interface Home { role: "admin" | "leader"; area: string | null; ends_on: string | null; urgent: number; reports: number; notes: number; places: number; requests: number; conflicts: number; old: number }
export interface WaitingPlace extends PlaceLine { type: string; description: string | null; website: string | null; at: string; note: string | null; by: Who | null }
export interface ReviewLine { place: PlaceLine; question: string; answer: string | null; capacity: number | null; on: string; verified_on: string | null; given: Given[] | null }
export interface AdminPhoto { id: string; place: PlaceLine; alt: string; credit: string; at: string; by: Who | null; hidden: boolean }

const SAID: Record<string, string> = {
  sign_in: "You were signed out. Sign in again.",
  staff_only: "Your account can’t do this.",
  second_step: "Enter a code from your authenticator app again. Reload the page to do that.",
  outside_area: "That place is outside your area.",
  already_done: "Someone already did this, or it changed meanwhile. Reload to see what’s new.",
  newer_change: "This place was changed again later. Undo the later change first.",
  own_answer: "You can’t approve or verify something you gave yourself. Ask someone else on the team.",
  reason: "Say why first. It goes in the activity log.",
  is_staff: "End their role on the team first.",
  no_member: "That account doesn’t exist anymore, or it is blocked.",
  last_admin: "There has to be at least one admin. Make someone else an admin first.",
  no_place: "This place isn’t on the map anymore.",
  not_valid: "Something here isn’t complete or can’t be used. Check it and try again.",
  too_long: "Something is too long. Shorten it and try again.",
  outside: "The location has to be in New England.",
};
export const problemOf = (error: unknown) => (error instanceof Refused && SAID[error.said]) || "That didn’t work. Check your connection and try again.";

export const readAdmin = <T>(name: string, given: object = {}) => asMember(name, given) as Promise<T>;

/** Do something, and forget what the map had loaded, because it may have changed. */
export async function changeAdmin<T = void>(name: string, given: object): Promise<T> {
  const answer = (await asMember(name, given)) as T;
  reloadShared();
  return answer;
}

export interface Loaded<T> { data?: T; problem?: string; reload: () => void }

/** Load something for a screen, and again after a change. Older answers never replace newer ones. */
export function useAdmin<T>(name: string, given: object = {}): Loaded<T> {
  const key = `${name} ${JSON.stringify(given)}`;
  const [state, setState] = useState<{ key: string; data?: T; problem?: string }>({ key });
  const [round, setRound] = useState(0);
  const latest = useRef(0);
  useEffect(() => {
    const mine = ++latest.current;
    readAdmin<T>(name, JSON.parse(key.slice(name.length + 1))).then(
      (data) => { if (mine === latest.current) setState({ key, data }); },
      (error) => { if (mine === latest.current) setState({ key, problem: problemOf(error) }); },
    );
  }, [key, name, round]);
  const reload = useCallback(() => setRound((n) => n + 1), []);
  return state.key === key ? { ...state, reload } : { reload };
}

const LABELS = new Map(RUBRIC.flatMap((section) => section.items.map((item) => [item.key, item.label])));
export const labelOf = (question: string) => (question === "notes" ? "Notes" : LABELS.get(question) ?? question);

const REASON_LABELS: Record<string, string> = {
  closed: "Closed for good", moved: "Moved, or the pin is wrong", wrong_details: "Wrong name, address or type", duplicate: "On the map twice",
  private: "A home or private place", harmful: "Untrue, offensive or private information", other: "Something else",
};
const PHOTO_REASON_LABELS: Record<string, string> = { private: "Photo shows a person or something private", harmful: "Photo is offensive or harmful", wrong_details: "Photo isn’t of this place", other: "Something else about a photo" };
export const reasonLabel = (r: Pick<Report, "reason" | "photo">) => (r.photo ? PHOTO_REASON_LABELS : REASON_LABELS)[r.reason] ?? r.reason;
export const OUTCOMES = [
  { value: "fixed", label: "Fixed it" },
  { value: "no_problem", label: "Checked, nothing was wrong" },
  { value: "cannot_tell", label: "Can’t tell from here" },
  { value: "spam", label: "Spam" },
];
export const ACTIONS: Record<string, string> = {
  corrected_place: "Corrected a place", closed_place: "Marked a place closed", hid_place: "Hid a place", merged_place: "Merged a repeated place", approved_place: "Approved a new place",
  hid_answer: "Hid an answer or note", approved_note: "Approved a note", verified: "Verified an answer", closed_report: "Closed a report",
  blocked_member: "Blocked a member", unblocked_member: "Unblocked a member", undid_work: "Hid everything someone shared", erased_member: "Erased an account and what it shared",
  found_by_email: "Found a member by email", saw_email: "Looked at a member’s email", made_admin: "Made someone an admin", made_leader: "Made someone a local leader", ended_role: "Ended someone’s role", declined_leader: "Declined a leader request",
  described_photo: "Changed a photo’s description", hid_photo: "Hid a photo", deleted_photo: "Deleted a photo for good", imported: "Brought in answers from Queer Era", exported: "Made a file for Queer Era", undid: "Undid something",
};

export const when = (at: string) => new Date(at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
