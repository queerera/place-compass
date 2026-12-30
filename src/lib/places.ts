import burlington from "@/data/burlington.json";
import { QUESTIONS, type Answers, type AnswerValue, type QuestionKey } from "./questions";
import { CAPACITY, RUBRIC_KEYS, type Hours } from "./rubric";

export type PlaceIcon = "cafe" | "food" | "shop" | "arts" | "library" | "park" | "clinic" | "community" | "transit";

/** What people have said about a place, and the day each answer was checked. */
export interface Check {
  answers: Answers;
  dates: Partial<Record<string, string>>;
  capacity?: number;
  notes?: string;
}

/** The parts of the submission form that describe the place itself. */
export interface OwnPlace {
  id: string;
  name: string;
  description: string;
  address: string;
  lon: number;
  lat: number;
  categories: string[];
  alignment?: string;
  website?: string;
  phone?: string;
  social: Partial<Record<string, string>>;
  hours: Hours;
  alwaysOpen: boolean;
}

export interface Place extends Check {
  id: string;
  name: string;
  type: string;
  icon: PlaceIcon;
  address: string;
  lon: number;
  lat: number;
  /** Set only for places added on this device. */
  own?: OwnPlace;
}

/** Places added on this device. Real places never have ids like this. */
export const OWN_ID = /^my-[0-9a-f]{8}$/;

export const TOWN = "Burlington, Vermont";

/** These are real places, so nothing is assumed: every answer starts empty. */
export const PLACES: readonly Place[] = burlington.map(({ id, name, type, icon, address, lon, lat }) => ({
  id, name, type, icon: icon as PlaceIcon, address, lon, lat, answers: {}, dates: {},
}));

const ICONS: [PlaceIcon, string[]][] = [
  ["cafe", ["Cafe", "Bakery"]],
  ["food", ["Restaurant", "Food", "Bar", "Brewery", "Winery", "Nightclub"]],
  ["library", ["Library", "Tool Library", "Institute of Learning"]],
  ["arts", ["Theater", "Museum", "Gallery", "Comedy", "Creative", "Art Studio", "Dance Studio", "Heritage Site", "Event Venue"]],
  ["park", ["Park", "Outdoor", "Nature Preserve", "Farm", "Farmstand", "Summer Camp"]],
  ["clinic", ["Clinic", "Hospital", "Healthcare", "Medicine", "Rehabilitation", "Therapy", "Veterinary"]],
  ["transit", ["Transit"]],
  ["shop", ["Retail", "Apparel", "Florist", "Bank", "Beauty", "Hair", "Business"]],
];

export function placeFromOwn(own: OwnPlace): Place {
  const icon = own.categories.map((c) => ICONS.find(([, names]) => names.includes(c))?.[0]).find(Boolean) ?? "community";
  return { id: own.id, name: own.name, type: own.categories.join(", "), icon, address: own.address, lon: own.lon, lat: own.lat, answers: {}, dates: {}, own };
}

export const categoriesOf = (place: Place) => place.own?.categories ?? [place.type];

/** The address to show and to look up in a directions app. */
export const fullAddress = (place: Place) => (place.own ? place.address : `${place.address}, Burlington, VT`);

export const isAnswered = (value: AnswerValue | undefined) => value !== undefined && value !== "not_set" && value !== "unsure";

const hasAnswer = (place: Check, key: string) => (key === CAPACITY ? place.capacity !== undefined : isAnswered(place.answers[key]));

export const countAnswers = (place: Check, keys: readonly string[] = RUBRIC_KEYS) => keys.filter((key) => hasAnswer(place, key)).length;

export const hasAnswers = (place: Check) => countAnswers(place) > 0;

export function openQuestions(place: Place): QuestionKey[] {
  return QUESTIONS.map((q) => q.key).filter((key) => !isAnswered(place.answers[key]));
}

export function answerSummary(place: Place): string {
  const done = countAnswers(place);
  return done ? `${done} of ${RUBRIC_KEYS.length} questions answered` : "No answers yet";
}

/** The most recent day any answer was checked. "Unsure" doesn't verify anything. */
export function lastVerified(place: Check): string | undefined {
  return RUBRIC_KEYS.filter((key) => hasAnswer(place, key)).map((key) => place.dates[key]).filter((day) => day !== undefined).sort().at(-1);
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
