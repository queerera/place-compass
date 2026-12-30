"use client";

import { useMemo, useSyncExternalStore } from "react";
import { PLACES, withLocalAnswers, type LocalAnswers } from "./places";
import { ANSWERS, QUESTIONS, type Answer, type QuestionKey } from "./questions";

/**
 * Everything here stays on this device. "My needs" and saved places can hint at
 * someone's disability or identity, so they are not sent anywhere.
 */
export interface DeviceState {
  saved: string[];
  needs: QuestionKey[];
  answers: LocalAnswers;
}

const STORAGE_KEY = "place-compass:v1";
const EMPTY: DeviceState = { saved: [], needs: [], answers: {} };
const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cached: DeviceState = EMPTY;

const isQuestion = (key: unknown): key is QuestionKey => QUESTIONS.some((q) => q.key === key);
const isAnswer = (value: unknown): value is Answer => ANSWERS.some((a) => a === value);

/** Read stored text, dropping anything that is not in the expected shape. */
export function parseState(raw: string | null): DeviceState {
  if (!raw) return EMPTY;
  try {
    const data = JSON.parse(raw) as Partial<Record<keyof DeviceState, unknown>>;
    const answers: LocalAnswers = {};
    if (data.answers && typeof data.answers === "object") {
      for (const [id, given] of Object.entries(data.answers)) {
        if (!PLACES.some((p) => p.id === id) || !given || typeof given !== "object") continue;
        answers[id] = Object.fromEntries(
          Object.entries(given).filter(([key, value]) => isQuestion(key) && isAnswer(value)),
        );
      }
    }
    return {
      saved: Array.isArray(data.saved) ? data.saved.filter((id) => PLACES.some((p) => p.id === id)) : [],
      needs: Array.isArray(data.needs) ? data.needs.filter(isQuestion) : [],
      answers,
    };
  } catch {
    return EMPTY;
  }
}

function read(): DeviceState {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return cached; // Storage is blocked: keep what this visit has.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cached = parseState(raw);
  }
  return cached;
}

function write(next: DeviceState) {
  cached = next;
  try {
    const raw = JSON.stringify(next);
    localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
  } catch {
    // Storage is blocked or full: the change lasts for this visit only.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

const toggle = <T,>(list: T[], item: T) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

export const toggleSaved = (id: string) => write({ ...read(), saved: toggle(read().saved, id) });
export const toggleNeed = (key: QuestionKey) => write({ ...read(), needs: toggle(read().needs, key) });
export const saveAnswers = (id: string, given: Partial<Record<QuestionKey, Answer>>) => {
  const state = read();
  write({ ...state, answers: { ...state.answers, [id]: { ...state.answers[id], ...given } } });
};
export const clearDevice = () => write(EMPTY);

export function useDevice() {
  const state = useSyncExternalStore(subscribe, read, () => EMPTY);
  const places = useMemo(() => withLocalAnswers(PLACES, state.answers), [state.answers]);
  return { ...state, places };
}
