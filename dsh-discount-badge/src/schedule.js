/**
 * DeepSeek's pricing calendar, as pure functions.
 *
 * DeepSeek bills off-peak (half price) everywhere except two weekday blocks:
 * Monday–Friday 01:00–04:00 and 06:00–10:00 UTC. Weekends are off-peak all day,
 * and so are Chinese public holidays — this module knows nothing about the
 * holiday list, so a weekday holiday is reported as peak. Every entry point
 * takes an epoch-millisecond timestamp, which keeps the calendar testable and
 * independent of the app's clock handling.
 *
 * These declarations are concatenated into the browser bundle by
 * `scripts/build-client.mjs`, which strips the leading `export ` keyword; the
 * same functions are imported directly by `test/schedule.test.mjs`.
 */

/** One minute in milliseconds: the resolution of the pricing calendar. */
export const MINUTE = 60000

/** One hour in milliseconds. */
export const HOUR = 3600000

/** One day in milliseconds. */
export const DAY = 86400000

/**
 * Full-price blocks, in UTC hours, as `[start, end)` pairs.
 *
 * @see https://api-docs.deepseek.com/quick_start/pricing/
 */
export const PEAK_BLOCKS = [
  [1, 4],
  [6, 10],
]

/** How far ahead the transition scan looks; no gap is longer than a weekend. */
const SCAN_HORIZON = 8 * DAY

/**
 * Is `ms` inside a full-price block?
 * @param {number} ms - epoch milliseconds.
 * @returns {boolean} true for peak (full price), false for off-peak (50% off).
 */
export function isPeakAt(ms) {
  const at = new Date(ms)
  const day = at.getUTCDay()
  // Saturday and Sunday are off-peak for the whole day.
  if (day === 0 || day === 6) return false
  const hour = at.getUTCHours()
  for (const [start, end] of PEAK_BLOCKS) {
    if (hour >= start && hour < end) return true
  }
  return false
}

/** Memo of the transition scan, keyed by UTC minute, since the calendar is fixed. */
let cachedMinute = Number.NaN
let cachedUntil = 0

/**
 * The first moment after `ms` whose pricing state differs from `ms`'s.
 *
 * The scan steps minute by minute from the next minute boundary, which is the
 * calendar's resolution, and is memoized per minute because the badge asks on
 * every tick. The worst case (a long weekend) is about 1,500 cheap iterations.
 *
 * @param {number} ms - epoch milliseconds.
 * @returns {number} epoch milliseconds of the next transition.
 */
export function nextChangeAt(ms) {
  const minute = Math.floor(ms / MINUTE)
  if (minute === cachedMinute) return cachedUntil
  const peak = isPeakAt(ms)
  const horizon = ms + SCAN_HORIZON
  let until = horizon
  for (let cursor = (minute + 1) * MINUTE; cursor <= horizon; cursor += MINUTE) {
    if (isPeakAt(cursor) !== peak) {
      until = cursor
      break
    }
  }
  cachedMinute = minute
  cachedUntil = until
  return until
}

/**
 * The pricing state at one instant.
 * @param {number} ms - epoch milliseconds.
 * @returns {{ discount: boolean, until: number, remainingMs: number }} `discount`
 *   is true while the 50% off-peak rate applies, `until` is when that state
 *   ends, and `remainingMs` is the distance to it.
 */
export function windowStateAt(ms) {
  const until = nextChangeAt(ms)
  return {
    discount: !isPeakAt(ms),
    until,
    remainingMs: Math.max(0, until - ms),
  }
}

/**
 * A short countdown label: `18h 54m`, `1h 00m`, `29m`, `2d 14h`.
 *
 * Every number carries its own unit, so nothing here can be mistaken for a
 * clock time, and an hour-long value never collapses into `0:07`. The minutes
 * are rounded up so a fresh `29m` does not read as `28m` a second later.
 *
 * @param {number} ms - a non-negative duration.
 * @returns {string} the compact label.
 */
export function formatRemaining(ms) {
  const total = Math.max(0, Number(ms) || 0)
  const days = Math.floor(total / DAY)
  if (days >= 1) {
    return `${days}d ${Math.floor((total % DAY) / HOUR)}h`
  }
  const minutes = Math.max(1, Math.ceil(total / MINUTE))
  const hours = Math.floor(minutes / 60)
  if (hours >= 1) return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
  return `${minutes}m`
}
