import { isDay } from "./dates";
import { OWN_ID, SHARED_ID, type Check, type OwnPlace } from "./places";
import { ANSWERS, type Answer } from "./questions";
import { ALIGNMENTS, CAPACITY, CATEGORIES, DAYS, RUBRIC_KEYS, SOCIALS, type DayHours, type Hours } from "./rubric";

/* Reads what a device or the database holds, dropping anything that is not in the expected shape. */

const isAnswer = (value: unknown): value is Answer => ANSWERS.some((a) => a === value);
const isKey = (key: string) => RUBRIC_KEYS.includes(key);
export const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
export const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : undefined);

/** Only ordinary web links, so a saved link can never run code. */
export function webLink(value: unknown): string | undefined {
  const link = text(value);
  if (!link) return undefined;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`);
    return ["http:", "https:"].includes(url.protocol) && url.hostname.includes(".") ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function parseCheck(value: unknown): Check {
  const data = record(value);
  const capacity = data.capacity;
  return {
    answers: Object.fromEntries(Object.entries(record(data.answers)).filter(([key, a]) => isKey(key) && key !== CAPACITY && isAnswer(a))) as Check["answers"],
    dates: Object.fromEntries(Object.entries(record(data.dates)).filter(([key, day]) => isKey(key) && isDay(day))) as Check["dates"],
    capacity: typeof capacity === "number" && Number.isInteger(capacity) && capacity > 0 ? capacity : undefined,
    notes: text(data.notes),
  };
}

function parseHours(value: unknown): Hours {
  const days = record(value);
  const time = (t: unknown) => (typeof t === "string" && /^\d{2}:\d{2}$/.test(t) ? t : "");
  return Object.fromEntries(
    DAYS.filter((day) => days[day]).map((day) => {
      const given = record(days[day]);
      const hours: DayHours = { start: time(given.start), end: time(given.end) };
      if (time(given.start2) && time(given.end2)) Object.assign(hours, { start2: given.start2, end2: given.end2 });
      return [day, hours];
    }),
  );
}

export function parseOwn(value: unknown): OwnPlace | undefined {
  const data = record(value);
  const { id, lon, lat } = data;
  const name = text(data.name);
  if (typeof id !== "string" || !(OWN_ID.test(id) || SHARED_ID.test(id)) || !name || typeof lon !== "number" || typeof lat !== "number") return undefined;
  const social = record(data.social);
  return {
    id, name, lon, lat,
    description: text(data.description) ?? "",
    address: text(data.address) ?? "",
    categories: Array.isArray(data.categories) ? data.categories.filter((c) => CATEGORIES.includes(c)) : [],
    alignment: ALIGNMENTS.some((a) => a.value === data.alignment) ? (data.alignment as string) : undefined,
    website: webLink(data.website),
    phone: text(data.phone),
    social: Object.fromEntries(SOCIALS.map(({ key }) => [key, text(social[key])]).filter(([, v]) => v)),
    hours: parseHours(data.hours),
    alwaysOpen: data.alwaysOpen === true,
  };
}
