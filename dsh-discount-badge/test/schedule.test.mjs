/**
 * Calendar tests for the badge: fixed UTC instants against the published
 * DeepSeek pricing windows. Run with `node test/schedule.test.mjs`.
 */
import assert from 'node:assert/strict'
import { DAY, HOUR, MINUTE, formatRemaining, isPeakAt, nextChangeAt, windowStateAt } from '../src/schedule.js'

/** Shorthand for a UTC instant; month is 0-based. */
const utc = (month, day, hour, minute = 0) => Date.UTC(2026, month, day, hour, minute)

// 2026-12-13 is a Sunday: off-peak for the whole day, until Monday 01:00 UTC.
assert.equal(isPeakAt(utc(11, 13, 6, 6)), false)
assert.equal(nextChangeAt(utc(11, 13, 6, 6)), utc(11, 14, 1))
assert.equal(windowStateAt(utc(11, 13, 6, 6)).remainingMs, 18 * HOUR + 54 * MINUTE)
assert.equal(formatRemaining(windowStateAt(utc(11, 13, 6, 6)).remainingMs), '18h 54m')

// Monday: peak 01:00-04:00.
assert.equal(isPeakAt(utc(11, 14, 2)), true)
assert.equal(nextChangeAt(utc(11, 14, 2)), utc(11, 14, 4))
// The minute before the block opens is still off-peak.
assert.equal(isPeakAt(utc(11, 14, 0, 59)), false)
assert.equal(nextChangeAt(utc(11, 14, 0, 59)), utc(11, 14, 1))
// The gap between the two blocks is off-peak.
assert.equal(isPeakAt(utc(11, 14, 5)), false)
assert.equal(nextChangeAt(utc(11, 14, 5)), utc(11, 14, 6))
// After the second block, off-peak until the next day's 01:00.
assert.equal(isPeakAt(utc(11, 15, 10)), false)
assert.equal(nextChangeAt(utc(11, 15, 10)), utc(11, 16, 1))
// The first minute of a block is peak; the last second before 04:00 is too.
assert.equal(isPeakAt(utc(11, 15, 1)), true)
assert.equal(isPeakAt(utc(11, 15, 3, 59)), true)
assert.equal(nextChangeAt(utc(11, 15, 3, 59)), utc(11, 15, 4))

// Friday 11:00 → the weekend runs to Monday 01:00 (62 hours).
assert.equal(isPeakAt(utc(11, 11, 11)), false)
assert.equal(nextChangeAt(utc(11, 11, 11)), utc(11, 14, 1))

// Saturday is off-peak all day and jumps straight to Monday 01:00.
assert.equal(isPeakAt(utc(11, 12, 12)), false)
assert.equal(nextChangeAt(utc(11, 12, 12)), utc(11, 14, 1))

// Durations: hours+minutes, days, and sub-hour values never read as 0:07.
assert.equal(formatRemaining(29 * MINUTE), '29m')
assert.equal(formatRemaining(30000), '1m')
assert.equal(formatRemaining(HOUR), '1h 00m')
assert.equal(formatRemaining(59 * MINUTE + 30000), '1h 00m')
assert.equal(formatRemaining(18 * HOUR + 54 * MINUTE), '18h 54m')
assert.equal(formatRemaining(62 * HOUR), '2d 14h')
assert.equal(formatRemaining(25 * HOUR), '1d 1h')
assert.equal(formatRemaining(0), '1m')
assert.equal(formatRemaining(-5), '1m')

// The memo must answer the same minute identically and not leak across minutes.
assert.equal(nextChangeAt(utc(11, 13, 6, 6) + 1000), utc(11, 14, 1))
assert.equal(nextChangeAt(utc(11, 14, 2) + 30000), utc(11, 14, 4))

console.log('schedule.test.mjs: all assertions passed')
