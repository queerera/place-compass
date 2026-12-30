import type { AnswerSet, AnswerValue, QuestionKey } from "./questions";

export type PlaceIcon = "cafe" | "library" | "park" | "clinic" | "community" | "transit";

export interface Place {
  id: string;
  name: string;
  type: string;
  icon: PlaceIcon;
  miles: number;
  /** When someone last checked it, or null if nobody has. */
  checked: string | null;
  /** Position on the sample map drawing. */
  x: number;
  y: number;
  answers: AnswerSet;
}

const answers = (
  step_free_entrance: AnswerValue,
  stair_free_internal: AnswerValue,
  has_restrooms: AnswerValue,
  accessible_restroom: AnswerValue,
  all_gender_restrooms: AnswerValue,
): AnswerSet => ({
  step_free_entrance,
  stair_free_internal,
  has_restrooms,
  accessible_restroom,
  all_gender_restrooms,
});

/** Made-up places, used until the database is connected. */
export const PLACES: readonly Place[] = [
  { id: "corner-cafe", name: "Corner Cafe", type: "Cafe", icon: "cafe", miles: 0.2, checked: "December 2026", x: 81, y: 140, answers: answers("yes", "yes", "yes", "yes", "yes") },
  { id: "riverside-library", name: "Riverside Library", type: "Library", icon: "library", miles: 0.3, checked: "November 2026", x: 201, y: 180, answers: answers("yes", "yes", "yes", "yes", "no") },
  { id: "green-street-park", name: "Green Street Park", type: "Park", icon: "park", miles: 0.4, checked: "October 2026", x: 281, y: 140, answers: answers("sometimes", "yes", "no", "no", "no") },
  { id: "hillside-clinic", name: "Hillside Clinic", type: "Clinic", icon: "clinic", miles: 0.4, checked: "December 2026", x: 133, y: 250, answers: answers("yes", "yes", "yes", "unsure", "yes") },
  { id: "community-house", name: "Community House", type: "Community center", icon: "community", miles: 0.5, checked: "December 2026", x: 341, y: 234, answers: answers("sometimes", "sometimes", "yes", "yes", "yes") },
  { id: "depot-station", name: "Depot Station", type: "Transit", icon: "transit", miles: 0.6, checked: "September 2026", x: 43, y: 304, answers: answers("no", "no", "yes", "no", "no") },
  { id: "mill-bakery", name: "Mill Bakery", type: "Cafe", icon: "cafe", miles: 0.7, checked: null, x: 205, y: 310, answers: answers("not_set", "not_set", "not_set", "not_set", "not_set") },
  { id: "reading-room", name: "Reading Room", type: "Library", icon: "library", miles: 0.9, checked: "December 2026", x: 291, y: 316, answers: answers("not_set", "not_set", "yes", "not_set", "not_set") },
];

export type LocalAnswers = Record<string, Partial<AnswerSet>>;

/** Lay the answers given on this device over the sample ones. */
export function withLocalAnswers(places: readonly Place[], local: LocalAnswers): Place[] {
  return places.map((place) => ({ ...place, answers: { ...place.answers, ...local[place.id] } }));
}

export const isAnswered = (value: AnswerValue) => value !== "not_set" && value !== "unsure";

export function openQuestions(place: Place): QuestionKey[] {
  return (Object.keys(place.answers) as QuestionKey[]).filter((key) => !isAnswered(place.answers[key]));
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
