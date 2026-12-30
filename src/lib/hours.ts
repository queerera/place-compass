import { DAYS, type DayHours, type Hours } from "./rubric";
import { showTime } from "./dates";

const rangesOf = (day?: DayHours): [string, string][] =>
  day ? [[day.start, day.end] as [string, string], ...(day.start2 && day.end2 ? [[day.start2, day.end2] as [string, string]] : [])].filter(([a, b]) => a && b) : [];

export const showHours = (day?: DayHours) => rangesOf(day).map(([a, b]) => `${showTime(a)} to ${showTime(b)}`).join(", ") || "Closed";

/** Whether a place is open now, on New England time. Late hours can run past midnight. */
export function openNow(hours: Hours, now = new Date()): boolean {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", ...options }).format(now);
  const day = DAYS.findIndex((name) => name === part({ weekday: "long" }));
  const time = part({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return rangesOf(hours[DAYS[day]]).some(([a, b]) => (a < b ? a <= time && time < b : time >= a))
    || rangesOf(hours[DAYS[(day + 6) % 7]]).some(([a, b]) => b <= a && time < b);
}
