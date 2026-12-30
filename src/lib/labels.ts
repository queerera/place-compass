import type { IconName } from "@/components/Icon";
import { QUESTIONS } from "./questions";

/** A label on a photo. The spot goes from 0 to 1 across and down, so it fits any size. */
export interface PhotoLabel { kind: LabelKind; x: number; y: number; text?: string }

const ask = (key: string) => QUESTIONS.find((q) => q.key === key)!.ask;

/**
 * What people can point out, and the rubric questions each one can answer.
 * An answer is only ever saved when someone taps it, never guessed from a label.
 */
export const LABELS = [
  { kind: "entrance", name: "Entrance", icon: "door", asks: [{ key: "step_free_entrance", ask: ask("step_free_entrance") }] },
  { kind: "ramp", name: "Ramp", icon: "ramp", asks: [{ key: "step_free_entrance", ask: ask("step_free_entrance") }] },
  { kind: "stairs", name: "Stairs", icon: "stairs", asks: [{ key: "stair_free_internal", ask: ask("stair_free_internal") }] },
  { kind: "restroom", name: "Restroom", icon: "toilet", asks: [
    { key: "has_restrooms", ask: "Is there a sit-down toilet visitors can use?" },
    { key: "accessible_restroom", ask: "Is it accessible, with a wide door, grab bars and room to turn?" },
    { key: "all_gender_restrooms", ask: ask("all_gender_restrooms") },
  ] },
  { kind: "elevator", name: "Elevator", icon: "elevator", asks: [{ key: "elevator_access", ask: "Is there an elevator visitors can use, even with staff help?" }] },
  { kind: "door_button", name: "Door button", icon: "press", asks: [{ key: "auto_power_doors", ask: "Is there a push button that opens the door?" }] },
  { kind: "parking", name: "Parking", icon: "parking", asks: [{ key: "accessible_parking", ask: "Is there ample accessible parking within 100 feet of the entrance?" }] },
  { kind: "seating", name: "Seating", icon: "seat", asks: [{ key: "seating_available", ask: "Can visitors sit down without paying extra?" }] },
  { kind: "other", name: "Other", icon: "pin", asks: [] },
] as const satisfies readonly { kind: string; name: string; icon: IconName; asks: readonly { key: string; ask: string }[] }[];

export type LabelKind = (typeof LABELS)[number]["kind"];
export const MAX_LABEL = 30;

export const labelOf = (kind: LabelKind) => LABELS.find((l) => l.kind === kind) ?? LABELS[LABELS.length - 1];
export const labelName = (label: Pick<PhotoLabel, "kind" | "text">) => (label.kind === "other" && label.text?.trim()) || labelOf(label.kind).name;

/** Every question the labels raise, each one once. */
export function questionsFor(labels: readonly PhotoLabel[]) {
  const all = LABELS.filter((l) => labels.some((label) => label.kind === l.kind)).flatMap((l): readonly { key: string; ask: string }[] => l.asks);
  return all.filter((q, i) => all.findIndex((other) => other.key === q.key) === i);
}

/** A first description of the photo, such as "Entrance and stairs at Honey Road". */
export function describeLabels(labels: readonly PhotoLabel[], place: string): string {
  const names = labels.map((label, i) => (i && label.kind !== "other" ? labelName(label).toLowerCase() : labelName(label)));
  if (!names.length) return "";
  const list = names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${list} at ${place}`;
}
