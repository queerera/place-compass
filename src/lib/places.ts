import burlington from "@/data/burlington.json";
import { QUESTIONS, type AnswerSet, type AnswerValue, type QuestionKey } from "./questions";

export type PlaceIcon = "cafe" | "food" | "shop" | "arts" | "library" | "park" | "clinic" | "community" | "transit";

export interface Place {
  id: string;
  name: string;
  type: string;
  icon: PlaceIcon;
  address: string;
  lon: number;
  lat: number;
  answers: AnswerSet;
}

export const TOWN = "Burlington, Vermont";

/** These are real places, so nothing is assumed: every answer starts empty. */
const NO_ANSWERS = Object.fromEntries(QUESTIONS.map((q) => [q.key, "not_set"])) as AnswerSet;

export const PLACES: readonly Place[] = burlington.map(({ id, name, type, icon, address, lon, lat }) => ({
  id, name, type, icon: icon as PlaceIcon, address, lon, lat, answers: NO_ANSWERS,
}));

export type LocalAnswers = Record<string, Partial<AnswerSet>>;

/** Add the answers given on this device. */
export function withLocalAnswers(places: readonly Place[], local: LocalAnswers): Place[] {
  return places.map((place) => ({ ...place, answers: { ...place.answers, ...local[place.id] } }));
}

export const isAnswered = (value: AnswerValue) => value !== "not_set" && value !== "unsure";

export function openQuestions(place: Place): QuestionKey[] {
  return QUESTIONS.map((q) => q.key).filter((key) => !isAnswered(place.answers[key]));
}

export const hasAnswers = (place: Place) => openQuestions(place).length < QUESTIONS.length;

export function answerSummary(place: Place): string {
  const done = QUESTIONS.length - openQuestions(place).length;
  return done ? `${done} of ${QUESTIONS.length} questions answered` : "No answers yet";
}

/** Lowercase without accents or curly quotes, so "verita" finds "Verità". */
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[‘’]/g, "'").toLowerCase();

export function searchPlaces(places: readonly Place[], query: string): Place[] {
  const text = plain(query.trim());
  return places.filter((p) => plain(`${p.name} ${p.type} ${p.address}`).includes(text));
}

/**
 * Pin picture. The shape shows the step-free answer and the badge shows the
 * restroom answers, so neither relies on color alone.
 */
export function pinSrc(place: Place): string {
  const { answers: a } = place;
  const shape =
    a.step_free_entrance === "yes" ? "step-free"
    : a.step_free_entrance === "sometimes" ? "sometimes"
    : a.step_free_entrance === "no" ? "steps"
    : "unknown";
  let restroom = "";
  if (a.has_restrooms === "yes") {
    restroom = "-restroom";
    if (a.accessible_restroom === "yes") restroom += "-accessible";
    if (a.all_gender_restrooms === "yes") restroom += "-all-gender";
  }
  return `/pins/${place.icon}-${shape}${restroom}.svg`;
}
