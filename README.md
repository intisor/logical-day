# logical-day

<p>
  <a href="https://github.com/intisor/logical-day/actions/workflows/test.yml"><img alt="tests" src="https://github.com/intisor/logical-day/actions/workflows/test.yml/badge.svg"></a>
  <img alt="platform" src="https://img.shields.io/badge/TypeScript-ESM-3178c6?style=flat-square&labelColor=111">
  <img alt="dependencies" src="https://img.shields.io/badge/dependencies-0-2ea44f?style=flat-square">
  <img alt="tests" src="https://img.shields.io/badge/tests-20_passing-2ea44f?style=flat-square">
  <img alt="license" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square">
</p>

**Timezone-aware "which day is it for this user?" math.** Zero dependencies, no date library.

> Agents and editors: [`llms.txt`](llms.txt) is the machine-readable spec — signatures and
> the four timezone mistakes that produce "my streak reset at midnight" bug reports.

A user in Lagos taps the button at 01:30 on Tuesday. Their app records Monday. A user in
New York loses 40 minutes across a DST change. You ship a bug called *"my streak reset at
midnight"* and add a `timezone` column for the third time.

```bash
npm i logical-day
```

```js
import { logicalDate, nextWindowExpiry, WEEKENDS_EXEMPT } from 'logical-day';

const at = new Date('2026-12-01T00:30:00Z'); // 01:30 Tuesday in Lagos

logicalDate(at, 'Africa/Lagos');        // '2026-12-01'
logicalDate(at, 'Africa/Lagos', 120);   // '2026-11-30'  <- 2h grace, still Monday

// Weekends exempt: the window opened Friday closes at the end of Monday.
nextWindowExpiry('2026-12-04', 'Africa/Lagos', WEEKENDS_EXEMPT, 0);
// Date 2026-12-07T22:59:59.999Z
```

## Why not `date-fns` / `luxon` / `Temporal`?

All three are fine. This is for the case where you want **six functions and no install
weight** — an edge function, a React Native bundle, a Chrome service worker. The only
platform API used is `Intl.DateTimeFormat`, which every runtime has.

## API

| Export | Returns | Note |
| :--- | :--- | :--- |
| `logicalDate(instant, tz, graceMinutes)` | `'YYYY-MM-DD'` | subtract grace, then read the zone |
| `today(tz, graceMinutes, now?)` | `'YYYY-MM-DD'` | injectable clock |
| `parseISODate(date)` / `formatISODate(y,m,d)` | parts / string | throws on junk |
| `isoWeekday(date)` | `1`–`7` | Monday = 1 |
| `isExemptWeekday(date, mask)` | boolean | bitmask, below |
| `addDays(date, n)` | `'YYYY-MM-DD'` | month/year/leap safe |
| `daysBetween(from, to)` | number | signed |
| `datesBetween(startExclusive, endExclusive)` | `string[]` | exclusive both ends |
| `endOfDayUTC(date, tz)` | `Date` | resolves the offset **on that date** |
| `nextWindowExpiry(from, tz, mask, grace)` | `Date` | first non-exempt day's end + grace |
| `secondsUntilExpiry(...)` | number | floored at 0 |

Masks name the days that are **exempt** — skipped — not the days that count.
`WEEKENDS_EXEMPT` is `sat | sun` (`0b1100000`); there is deliberately no `WEEKDAYS_ONLY`,
because that name would mean Monday to Friday are skipped. Also exported: `NO_EXEMPT_DAYS`
and `EVERY_DAY` (which makes expiry impossible, so it throws).
`nextWindowExpiry` walks forward to the first *non-exempt* weekday and closes at its
end-of-day, so an exempt weekend pushes the deadline to Monday rather than pausing it.

## Two details that are easy to get wrong

**Grace is absolute time, not wall-clock time.** A 2-hour grace at 01:30 on the morning a
DST transition happens can land on either side of midnight depending on the zone. The tests
pin the New York case so a future refactor cannot silently change it.

**End-of-day must resolve the offset on that date.** `endOfDayUTC('2026-01-15')` and
`endOfDayUTC('2026-07-15')` differ by an hour in `America/New_York`. Anything that caches a
single offset will be wrong twice a year.

## Test

```bash
npm test      # node --test, runs TypeScript directly on Node >= 23.6
npm run build # tsc, for the published dist
```

20 tests, no fixtures, no network. The suite fails if any of the DST, leap-day, half-hour
offset or exclusion-mask cases regress.

## License

MIT © 2026 Abdulawwal Intisor

---

<sub>Built by **[INTItech.dev](https://intitech.dev)** — Intisor Abdulawwal</sub>
