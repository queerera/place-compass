import { NEW_ENGLAND } from "./listed";
import { record, text } from "./parse";
import { ANSWERS } from "./questions";
import { CAPACITY, RUBRIC_KEYS } from "./rubric";

/* Reads the file that comes from Queer Era. How to make it is in supabase/README.md. */

export interface Incoming { ref: string; name: string; lon: number; lat: number; answers: Record<string, { answer?: string; capacity?: number; on: string }> }

/** Shelters may have to keep their location private, so this never crosses. The database checks it too. */
const NEVER = ["onsite_housing"];

export function readExchange(file: string): { places: Incoming[]; left: { nothing: number; undated: number; outside: number; unreadable: number } } {
  const data: unknown = JSON.parse(file);
  if (!Array.isArray(data)) throw new Error("not a list");
  const places: Incoming[] = [];
  const left = { nothing: 0, undated: 0, outside: 0, unreadable: 0 };
  for (const item of data) {
    const row = record(item);
    const [ref, name, lon, lat] = [text(String(row.id ?? "")), text(row.name), Number(row.longitude), Number(row.latitude)];
    if (!ref || !name || row.longitude == null || row.latitude == null || !Number.isFinite(lon) || !Number.isFinite(lat)) { left.unreadable++; continue; }
    if (lon < NEW_ENGLAND.west || lon > NEW_ENGLAND.east || lat < NEW_ENGLAND.south || lat > NEW_ENGLAND.north) { left.outside++; continue; }
    const flags = Object.entries(record(row.accessibility_flags)).flatMap(([key, value]): [string, { answer?: string; capacity?: number }][] => {
      if (!RUBRIC_KEYS.includes(key) || NEVER.includes(key)) return [];
      if (key === CAPACITY) return Number.isInteger(Number(value)) && Number(value) > 0 ? [[key, { capacity: Number(value) }]] : [];
      // "Unsure" says nothing new.
      return value !== "unsure" && ANSWERS.some((a) => a === value) ? [[key, { answer: String(value) }]] : [];
    });
    if (!flags.length) { left.nothing++; continue; }
    const on = String(row.accessibility_updated_on ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) { left.undated++; continue; }
    places.push({ ref, name, lon, lat, answers: Object.fromEntries(flags.map(([key, value]) => [key, { ...value, on }])) });
  }
  return { places, left };
}
