import { asMember, loadActivity, Refused, type Reason } from "./account";
import { findShared, putShared, sharedLoaded, type Row } from "./listed";
import { countAnswers, OWN_ID, placeFromOwn, sharedIdOf, type Check, type OwnPlace, type Place } from "./places";
import { CAPACITY, RUBRIC_KEYS } from "./rubric";
import { settlePlace, type DeviceState } from "./store";

const valueOf = (check: Check, key: string) => (key === CAPACITY ? check.capacity : check.answers[key]);

/** Places and answers that are only on this device. The first test version kept answers without dates, and those can't be shared. */
export const waitingToShare = ({ checks, added }: Pick<DeviceState, "checks" | "added">): string[] =>
  [...new Set([...added.map((p) => p.id), ...Object.entries(checks).filter(([, check]) => check.notes || Object.keys(check.dates).length).map(([id]) => id)])];

/**
 * Share what a device holds about a place, and return the place's id from then on.
 * Only what differs from the shared answers is sent. "cleared" lists the answers
 * the person just removed, which takes back their own answers and nobody else's.
 */
export async function sharePlace(id: string, check: Check, own?: OwnPlace, cleared: string[] = []): Promise<string> {
  const target = OWN_ID.test(id) ? sharedIdOf(id) : id;
  // Without the shared answers, other people’s would be sent as this person’s.
  if (!sharedLoaded()) throw new Refused("failed");
  const now: Place | undefined = findShared(target);
  const answers: Record<string, object | null> = Object.fromEntries(cleared.map((key) => [key, null]));
  const left: Check = { answers: {}, dates: {} };
  for (const key of RUBRIC_KEYS) {
    const value = valueOf(check, key);
    const on = check.dates[key];
    if (value === undefined) continue;
    if (!on) {
      if (key === CAPACITY) left.capacity = check.capacity;
      else left.answers[key] = check.answers[key];
    } else if (!now || valueOf(now, key) !== value || (now.dates[key] ?? "") < on) {
      answers[key] = key === CAPACITY ? { capacity: value, on } : { answer: value, on };
    }
  }
  if (check.notes && check.notes !== now?.notes) {
    const on = Object.values(check.dates).filter((day) => day !== undefined).sort().at(-1) ?? new Date().toISOString().slice(0, 10);
    answers.notes = { note: check.notes, on };
  }
  // Who may set queer alignment is not decided yet, so it is not shared.
  const about = own && { ...own, id: undefined, alignment: undefined, icon: placeFromOwn(own).icon };
  if (about || Object.keys(answers).length) {
    putShared(target, (await asMember("share_place", { place: target, answers, about: about ?? null })) as Row | null);
    loadActivity().catch(() => {}); // Only the profile's numbers wait for this.
  }
  await settlePlace(id, target, countAnswers(left) ? left : undefined);
  return target;
}

export async function removeSharedPlace(id: string) {
  await asMember("remove_my_place", { place: id });
  putShared(id);
  await settlePlace(id, id);
  loadActivity().catch(() => {});
}

export const SHARE_PROBLEMS: Record<Reason, string> = {
  sign_in: "Please sign in again to share it.",
  blocked: "This account can’t share anything right now. Write to support@queerera.org if you think that’s a mistake.",
  too_many: "You’ve shared a lot today, thank you! Please share the rest tomorrow.",
  too_long: "Something in it is too long. Shorten the description or notes and try again.",
  outside: "Place Compass only covers New England for now.",
  not_yours: "Only the person who added this place can change its details.",
  others_added: "Other people have added to this place, so it can’t be removed. You can report a problem instead.",
  no_place: "This place isn’t on the map anymore.",
  not_valid: "Something in it couldn’t be read. Please check your answers and try again.",
  failed: "The connection failed. Please try again.",
};
