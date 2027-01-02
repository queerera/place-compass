import burlington from "@/data/burlington.json";
import { ANSWER_LABELS, QUESTIONS, type Answer, type Answers, type AnswerValue, type QuestionKey } from "./questions";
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
  /** The two letters after the address. Places kept before New England was added have none, and are in Vermont. */
  state?: string;
  lon: number;
  lat: number;
  /** Set for places that someone added with the form, here or on another device. */
  own?: OwnPlace;
  /** Set for places listed straight from public maps, which nobody here has reviewed. */
  listed?: boolean;
  /** What OpenStreetMap says, for the pin only. Nobody here has checked it, so it is never an answer. */
  osm?: OsmPin;
  /** When staff confirmed an answer, or two people agreed on it. */
  verified?: Partial<Record<string, string>>;
  /** Questions whose answer came from another list. */
  imported?: string[];
  /** Approved photos that everyone can see. */
  photos?: SharedPhoto[];
  /** The day it closed for good. */
  goneOn?: string;
  /** Added by this person and not reviewed yet, so nobody else sees it. */
  waiting?: boolean;
}

export interface SharedPhoto { id: string; alt: string; credit: string }

export interface OsmPin { wheelchair?: Answer; restroom: boolean; accessible: boolean; allGender: boolean }

/** Places added on this device. Real places never have ids like this. */
export const OWN_ID = /^my-[0-9a-f]{8}$/;

/** The same places once they are shared. The database gives no other place an id like this. */
export const SHARED_ID = /^pc-[0-9a-f]{8}$/;
export const sharedIdOf = (id: string) => id.replace(/^my-/, "pc-");

/** Places from public maps: a numbered OpenStreetMap object or an Overture Maps record. */
export const LISTED_ID = /^(osm-[nwr]\d+|ov-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;

/** What is kept about a public-map place on a device. */
export type ListedPlace = Pick<Place, "id" | "name" | "type" | "icon" | "address" | "state" | "lon" | "lat">;

/**
 * The first test version had 33 hand-picked places with short ids. They are now
 * ordinary public-map places, so anything kept under an old id moves to the new one.
 */
export const OLD_IDS: ReadonlyMap<string, ListedPlace> = new Map(burlington.map(({ id, name, type, icon, address, lon, lat, overtureId }) =>
  [id, { id: `ov-${overtureId}`, name, type, icon: icon as PlaceIcon, address: `${address}, Burlington`, lon, lat }]));
export const currentId = (id: string) => OLD_IDS.get(id)?.id ?? id;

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
export const fullAddress = (place: Place) =>
  place.own || SHARED_ID.test(place.id) ? place.address
  : place.address ? `${place.address}, ${place.state ?? "VT"}` : "No street address listed";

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

const searchable = new Map<string, { from: string; name: string; all: string }>();
/** Thousands of places are searched on every key press, so their plain text is kept. */
function searchText(place: Place) {
  const from = `${place.name} ${place.type} ${place.address}`;
  let kept = searchable.get(place.id);
  if (kept?.from !== from) searchable.set(place.id, kept = { from, name: plain(place.name), all: plain(from) });
  return kept!;
}

/** Matches on the name come first. */
export function searchPlaces(places: readonly Place[], query: string): Place[] {
  const text = plain(query.trim());
  if (!text) return [...places];
  const found = places.filter((p) => searchText(p).all.includes(text));
  const inName = (p: Place) => searchText(p).name.includes(text);
  return [...found.filter(inName), ...found.filter((p) => !inName(p))];
}

/** Other places at the same spot, such as shops sharing one door. Their pins cover each other at any zoom. */
export const sameSpot = (place: Place, places: readonly Place[]) =>
  places.filter((p) => p.id !== place.id && Math.hypot((p.lon - place.lon) * 79400, (p.lat - place.lat) * 111200) < 6);

/**
 * Pin picture. The shape shows the step-free answer and the badge shows the
 * restroom answers, so neither relies on color alone. A dashed outline means
 * nobody here has checked it: either nothing is known, or OpenStreetMap says so.
 */
export function pinSrc(place: Place): string {
  const osm = osmPin(place);
  const a = shownAnswers(place);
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
  return `/pins/${place.icon}-${shape}${restroom}${osm && shape !== "unknown" ? "-unchecked" : ""}.svg`;
}

/** OpenStreetMap's facts for the pin. People's answers replace all of them, so a pin never mixes the two. */
export const osmPin = (place: Place) => (hasAnswers(place) ? undefined : place.osm);

/** What pins and filters go by: people's answers, or else OpenStreetMap's facts. "Stair-free inside" has no match there. */
export function shownAnswers(place: Place): Answers {
  const osm = osmPin(place);
  return osm ? {
    step_free_entrance: osm.wheelchair, has_restrooms: osm.restroom ? "yes" : undefined,
    accessible_restroom: osm.accessible ? "yes" : undefined, all_gender_restrooms: osm.allGender ? "yes" : undefined,
  } : place.answers;
}

/** The same facts in words. */
export const describeOsm = ({ wheelchair, restroom, accessible, allGender }: OsmPin) =>
  [wheelchair && `Wheelchair access: ${ANSWER_LABELS[wheelchair]}`, restroom && "Has restrooms", accessible && "Accessible restroom", allGender && "All-gender restroom"].filter(Boolean).join(". ");
