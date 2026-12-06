/**
 * logical-day — "which day is it for this user?", answered without a date library.
 *
 * The problem this solves: a user in Lagos taps the button at 01:30 Tuesday. Their
 * app calls it Monday. A user in São Paulo misses by 40 minutes across a DST change.
 * You ship a bug report titled "my streak reset at midnight".
 *
 * A *logical day* is a calendar date in the user's IANA timezone after subtracting a
 * grace window, so "I was up until 2 AM" still counts as the previous day.
 *
 * Pure functions over ISO `YYYY-MM-DD` strings and `Date` instants. No deps.
 */

/** Monday = bit 0 … Sunday = bit 6. */
export const WEEKDAY_BITS = {
  monday: 1 << 0,
  tuesday: 1 << 1,
  wednesday: 1 << 2,
  thursday: 1 << 3,
  friday: 1 << 4,
  saturday: 1 << 5,
  sunday: 1 << 6,
} as const;

/**
 * Saturday and Sunday exempt — the common "business days only" policy.
 *
 * Read the direction: a mask names the days that are **exempt** (skipped), not the days
 * that count. So this is `sat | sun`, and `WEEKDAYS_ONLY` does not exist — that name
 * would mean Monday to Friday are skipped.
 */
export const WEEKENDS_EXEMPT = (1 << 5) | (1 << 6);
/** No weekday is exempt: every day counts. */
export const NO_EXEMPT_DAYS = 0;
/** Every weekday exempt. Not a usable policy — `nextWindowExpiry` throws. */
export const EVERY_DAY = 0b1111111;

const MS_PER_DAY = 86_400_000;

/** Parse `YYYY-MM-DD` into its numeric parts. Throws on anything else. */
export function parseISODate(date: string): [year: number, month: number, day: number] {
  const parts = date.split('-');
  if (parts.length !== 3) {
    throw new Error(`Invalid date "${date}": expected YYYY-MM-DD`);
  }
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    throw new Error(`Invalid date "${date}": expected YYYY-MM-DD`);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Out-of-range date "${date}"`);
  }
  return [year, month, day];
}

/** Format numeric parts as `YYYY-MM-DD`. */
export function formatISODate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * The logical date for an instant: subtract the grace window, then read the
 * calendar date in `timeZone`.
 *
 * A user in `Africa/Lagos` acting at 01:30 Tuesday with a 120-minute grace window
 * is still on Monday: 01:30 − 2h = 23:30 Monday.
 *
 * @param instant      the moment something happened
 * @param timeZone     IANA zone, e.g. `Africa/Lagos`
 * @param graceMinutes minutes after midnight that still belong to the previous day
 */
export function logicalDate(instant: Date, timeZone = 'UTC', graceMinutes = 0): string {
  const shifted = new Date(instant.getTime() - graceMinutes * 60_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(shifted);
}

/** The logical date for "now". Thin wrapper around {@link logicalDate}. */
export function today(timeZone = 'UTC', graceMinutes = 0, now: Date = new Date()): string {
  return logicalDate(now, timeZone, graceMinutes);
}

/** ISO weekday for a logical date: Monday = 1 … Sunday = 7. */
export function isoWeekday(date: string): number {
  const [year, month, day] = parseISODate(date);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

/** True when the date's weekday is set in the bitmask. */
export function isExemptWeekday(date: string, exemptMask: number): boolean {
  if (!exemptMask) return false;
  return (exemptMask & (1 << (isoWeekday(date) - 1))) !== 0;
}

/** Add (or subtract) whole days to a date string. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = parseISODate(date);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return formatISODate(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = parseISODate(from);
  const [y2, m2, d2] = parseISODate(to);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / MS_PER_DAY);
}

/** Every date strictly between the two bounds. */
export function datesBetween(startExclusive: string, endExclusive: string): string[] {
  const out: string[] = [];
  let cursor = addDays(startExclusive, 1);
  while (daysBetween(cursor, endExclusive) > 0) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return out;
}

/**
 * 23:59:59.999 on a logical date, as an exact UTC instant.
 *
 * Resolves the zone offset *at that date*, so a DST change on the boundary day
 * lands on the right instant rather than a fixed +/-N.
 */
export function endOfDayUTC(date: string, timeZone: string): Date {
  const [year, month, day] = parseISODate(date);
  const guess = new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  }).formatToParts(guess);

  const pick: Record<string, string> = {};
  for (const part of parts) pick[part.type] = part.value;

  const hour = Number(pick.hour) === 24 ? 0 : Number(pick.hour);
  const asLocal = Date.UTC(
    Number(pick.year),
    Number(pick.month) - 1,
    Number(pick.day),
    hour,
    Number(pick.minute),
    Number(pick.second),
    999,
  );

  return new Date(guess.getTime() - (asLocal - guess.getTime()));
}

/**
 * When does the current window close?
 *
 * Walks forward from `fromDate` to the first date whose weekday is not exempt,
 * then returns that date's end-of-day in the user's zone, plus the grace window.
 */
export function nextWindowExpiry(
  fromDate: string,
  timeZone: string,
  exemptMask = 0,
  graceMinutes = 0,
): Date {
  let cursor = addDays(fromDate, 1);
  let guard = 0;
  while (isExemptWeekday(cursor, exemptMask)) {
    cursor = addDays(cursor, 1);
    if (++guard > 14) throw new Error('exemptMask covers every weekday; no window can expire');
  }
  return new Date(endOfDayUTC(cursor, timeZone).getTime() + graceMinutes * 60_000);
}

/** Seconds remaining until {@link nextWindowExpiry}, floored at zero. */
export function secondsUntilExpiry(
  fromDate: string,
  timeZone: string,
  exemptMask = 0,
  graceMinutes = 0,
  now: Date = new Date(),
): number {
  const expiry = nextWindowExpiry(fromDate, timeZone, exemptMask, graceMinutes);
  return Math.max(0, Math.floor((expiry.getTime() - now.getTime()) / 1000));
}
