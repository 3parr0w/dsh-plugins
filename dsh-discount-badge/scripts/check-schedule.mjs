/**
 * Check the plugin's hard-coded pricing calendar against DeepSeek's published
 * page, and say exactly what to change when they diverge.
 *
 * The badge cannot read the schedule at runtime — the pricing page is a
 * separate origin with no CORS grant, and a badge must work offline — so the
 * two peak blocks live in `src/schedule.js`. That is a maintenance point: this
 * script makes the maintenance cheap and unambiguous.
 *
 * It reads the page's own Markdown twin (`…/pricing.md`), which is the same
 * text the docs site renders, and verifies three claims the plugin depends on:
 *
 *   1. the peak hour blocks equal `PEAK_BLOCKS`;
 *   2. off-peak is still half of peak (the badge's "50% off");
 *   3. weekends are still off-peak (the badge treats Saturday and Sunday as
 *      discount days without consulting the calendar).
 *
 * Exit codes: 0 the schedule still matches, 1 it changed (read the output),
 * 2 the page could not be fetched or parsed.
 *
 * Usage: node scripts/check-schedule.mjs
 */
import { PEAK_BLOCKS } from '../src/schedule.js'

const SOURCE = 'https://api-docs.deepseek.com/quick_start/pricing.md'

/** The documented sentence this plugin encodes, used in the failure output. */
const EXPECTED = PEAK_BLOCKS.map(([start, end]) => `${pad(start)}:00-${pad(end)}:00 UTC`).join(' and ')

/** Two-digit hour. */
function pad(hour) {
  return String(hour).padStart(2, '0')
}

/** The plugin's blocks, in the same `HH:00-HH:00` shape the page uses. */
function describe(blocks) {
  return blocks.map(([start, end]) => `${pad(start)}:00-${pad(end)}:00`).join(', ')
}

/** Fetch the Markdown page, bounded in time so a hung request fails loudly. */
async function fetchPage() {
  const response = await fetch(SOURCE, {
    headers: { 'user-agent': 'dsh-discount-badge schedule check' },
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error(`${SOURCE} answered HTTP ${response.status}`)
  return response.text()
}

/** The page's `(2) Off-peak rates …` footnote, or undefined when absent. */
function footnote(page) {
  return page
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /peak hours are/i.test(line))
}

/**
 * Parse every `HH:MM - HH:MM` window in a sentence into `[startHour, endHour]`
 * pairs, keeping the raw minutes so a half-hour boundary is detectable.
 * @param {string} sentence - the footnote.
 * @returns {Array<[number, number, number, number]>} start hour/minute, end hour/minute.
 */
function parseWindows(sentence) {
  return [...sentence.matchAll(/(\d{1,2}):(\d{2})\s*(?:-|–|—|to)\s*(\d{1,2}):(\d{2})/g)].map((match) => [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
  ])
}

const problems = []

let page
try {
  page = await fetchPage()
} catch (error) {
  console.error(`check-schedule: cannot read the pricing page — ${error.message}`)
  console.error('Retry later, or read it by hand and compare with src/schedule.js.')
  process.exit(2)
}

const line = footnote(page)
if (line === undefined) {
  console.error('check-schedule: the pricing page no longer has a "Peak hours are …" line.')
  console.error('The page was reworded — read it by hand and update src/schedule.js:')
  console.error(`  ${SOURCE}`)
  process.exit(2)
}

const windows = parseWindows(line)
const published = windows.map(([startHour, , endHour]) => [startHour, endHour])
const halfHour = windows.some(([, startMinute, , endMinute]) => startMinute !== 0 || endMinute !== 0)

if (halfHour) {
  problems.push(
    'the published window is not aligned to whole hours, which the hour-granular PEAK_BLOCKS cannot express',
  )
} else if (JSON.stringify(published) !== JSON.stringify(PEAK_BLOCKS)) {
  problems.push(`peak blocks differ: published ${describe(published)}, plugin has ${describe(PEAK_BLOCKS)}`)
}

if (!/half of the peak rates/i.test(line)) {
  problems.push('off-peak is no longer documented as half price, so the "50% off" label is wrong')
}

if (!/including weekends/i.test(line)) {
  problems.push('weekends are no longer documented as off-peak, but isPeakAt() hard-codes them as off-peak')
}

console.log('DeepSeek pricing schedule check')
console.log(`  source   ${SOURCE}`)
console.log(`  footnote ${line}`)
console.log(`  plugin   ${EXPECTED}`)

if (problems.length === 0) {
  console.log('\nOK — the published schedule still matches src/schedule.js.')
  process.exit(0)
}

console.log('\nCHANGED — the badge now shows the wrong window:')
for (const problem of problems) console.log(`  • ${problem}`)
console.log('\nFix it in src/schedule.js, then rebuild the browser bundle:')
console.log('  1. update PEAK_BLOCKS (UTC hour pairs, end exclusive) and isPeakAt() if weekends changed')
console.log('  2. node test/schedule.test.mjs    (the tests encode the old calendar; update them too)')
console.log('  3. node scripts/build-client.mjs  (writes lib/client.js)')
console.log('  4. re-enable the plugin in Plugins so the open window reloads it')
process.exit(1)
