import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  EVERY_DAY,
  WEEKENDS_EXEMPT,
  NO_EXEMPT_DAYS,
  WEEKDAY_BITS,
  addDays,
  datesBetween,
  daysBetween,
  endOfDayUTC,
  formatISODate,
  isExemptWeekday,
  isoWeekday,
  logicalDate,
  nextWindowExpiry,
  parseISODate,
  secondsUntilExpiry,
  today,
} from '../src/index.ts';

describe('parseISODate / formatISODate', () => {
  it('round-trips', () => {
    assert.deepEqual(parseISODate('2026-12-31'), [2026, 12, 31]);
    assert.equal(formatISODate(2026, 12, 31), '2026-12-31');
    assert.equal(formatISODate(999, 1, 5), '0999-01-05');
  });

  it('rejects junk', () => {
    assert.throws(() => parseISODate('12/31/2026'));
    assert.throws(() => parseISODate('2026-13-01'));
    assert.throws(() => parseISODate('2026-01-32'));
    assert.throws(() => parseISODate('not-a-date'));
  });
});

describe('logicalDate', () => {
  it('keeps a 01:30 local action on the previous day inside the grace window', () => {
    // 00:30 UTC Tuesday = 01:30 Tuesday in Lagos (UTC+1)
    const instant = new Date('2026-12-01T00:30:00.000Z');
    assert.equal(logicalDate(instant, 'Africa/Lagos', 0), '2026-12-01');
    assert.equal(logicalDate(instant, 'Africa/Lagos', 120), '2026-11-30');
  });

  it('respects half-hour offsets', () => {
    // 20:00 UTC = 01:30 Wednesday in Kolkata (UTC+5:30)
    const instant = new Date('2026-12-01T20:00:00.000Z');
    assert.equal(logicalDate(instant, 'Asia/Kolkata'), '2026-12-02');
    assert.equal(logicalDate(instant, 'Asia/Kolkata', 120), '2026-12-01');
  });

  it('crosses a DST boundary correctly', () => {
    // US DST ends 2026-11-01 at 02:00 local. 06:30 UTC is 01:30 EST (UTC-5) that morning.
    const instant = new Date('2026-11-01T06:30:00.000Z');
    assert.equal(logicalDate(instant, 'America/New_York'), '2026-11-01');
    assert.equal(logicalDate(instant, 'America/New_York', 180), '2026-10-31');
  });

  it('handles a leap day', () => {
    assert.equal(logicalDate(new Date('2028-02-29T12:00:00.000Z'), 'UTC'), '2028-02-29');
  });

  it('today() defaults to UTC and accepts an injected clock', () => {
    const now = new Date('2026-03-15T23:30:00.000Z');
    assert.equal(today('UTC', 0, now), '2026-03-15');
    assert.equal(today('Asia/Tokyo', 0, now), '2026-03-16');
  });
});

describe('weekdays and masks', () => {
  it('uses ISO numbering', () => {
    assert.equal(isoWeekday('2026-11-30'), 1); // Monday
    assert.equal(isoWeekday('2026-12-06'), 7); // Sunday
  });

  it('reads the bitmask', () => {
    assert.equal(WEEKENDS_EXEMPT, 0b1100000, 'a mask names exempt days, not working days');
    assert.equal(NO_EXEMPT_DAYS, 0);
    assert.equal(EVERY_DAY, 0b1111111);
    assert.equal(isExemptWeekday('2026-12-05', WEEKDAY_BITS.saturday), true);
    assert.equal(isExemptWeekday('2026-12-04', WEEKDAY_BITS.saturday), false);
    assert.equal(isExemptWeekday('2026-12-05', 0), false);
    assert.equal(isExemptWeekday('2026-12-06', EVERY_DAY), true);
  });
});

describe('addDays / daysBetween / datesBetween', () => {
  it('walks months and years', () => {
    assert.equal(addDays('2026-01-31', 1), '2026-02-01');
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
    assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  });

  it('counts both directions', () => {
    assert.equal(daysBetween('2026-01-01', '2026-01-31'), 30);
    assert.equal(daysBetween('2026-01-31', '2026-01-01'), -30);
    assert.equal(daysBetween('2026-01-01', '2026-01-01'), 0);
  });

  it('lists exclusive bounds', () => {
    assert.deepEqual(datesBetween('2026-01-01', '2026-01-05'), [
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
    ]);
    assert.deepEqual(datesBetween('2026-01-01', '2026-01-02'), []);
  });
});

describe('endOfDayUTC', () => {
  it('lands on 23:59:59.999 local', () => {
    assert.equal(endOfDayUTC('2026-06-15', 'UTC').toISOString(), '2026-06-15T23:59:59.999Z');
    // Lagos is UTC+1 all year
    assert.equal(endOfDayUTC('2026-06-15', 'Africa/Lagos').toISOString(), '2026-06-15T22:59:59.999Z');
  });

  it('uses the offset in force on that date, not today', () => {
    // New York: EST (UTC-5) in January, EDT (UTC-4) in July
    assert.equal(endOfDayUTC('2026-01-15', 'America/New_York').toISOString(), '2026-01-16T04:59:59.999Z');
    assert.equal(endOfDayUTC('2026-07-15', 'America/New_York').toISOString(), '2026-07-16T03:59:59.999Z');
  });
});

describe('nextWindowExpiry', () => {
  it('uses tomorrow when tomorrow is a working day', () => {
    assert.equal(
      nextWindowExpiry('2026-11-30', 'UTC').toISOString(),
      '2026-12-01T23:59:59.999Z',
    );
  });

  it('skips exempt weekdays and lands on the next working day', () => {
    // Friday 2026-12-04, weekends exempt -> the window closes at the end of Monday.
    const expiry = nextWindowExpiry('2026-12-04', 'UTC', WEEKENDS_EXEMPT);
    assert.equal(isoWeekday('2026-12-07'), 1);
    assert.equal(expiry.toISOString(), '2026-12-07T23:59:59.999Z');
  });

  it('treats a single exempt weekday correctly', () => {
    // Thursday 2026-12-03, Friday exempt -> Saturday closes the window.
    const expiry = nextWindowExpiry('2026-12-03', 'UTC', WEEKDAY_BITS.friday);
    assert.equal(expiry.toISOString(), '2026-12-05T23:59:59.999Z');
  });

  it('adds the grace window to the deadline', () => {
    assert.equal(
      nextWindowExpiry('2026-11-30', 'UTC', 0, 120).toISOString(),
      '2026-12-02T01:59:59.999Z',
    );
  });

  it('refuses a mask with no working days', () => {
    assert.throws(() => nextWindowExpiry('2026-11-30', 'UTC', EVERY_DAY), /covers every weekday/);
  });

  it('reports seconds remaining, never negative', () => {
    const from = '2026-11-30';
    const before = new Date('2026-12-01T00:00:00.000Z');
    assert.equal(secondsUntilExpiry(from, 'UTC', 0, 0, before), 86_399);
    const after = new Date('2026-12-05T00:00:00.000Z');
    assert.equal(secondsUntilExpiry(from, 'UTC', 0, 0, after), 0);
  });
});
