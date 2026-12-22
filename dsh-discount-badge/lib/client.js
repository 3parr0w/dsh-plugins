window.__ModuleLoader__.load({
	id: "@local/dsh-discount-badge",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		// ---------- src/schedule.js ----------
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
		const MINUTE = 60000

		/** One hour in milliseconds. */
		const HOUR = 3600000

		/** One day in milliseconds. */
		const DAY = 86400000

		/**
		 * Full-price blocks, in UTC hours, as `[start, end)` pairs.
		 *
		 * @see https://api-docs.deepseek.com/quick_start/pricing/
		 */
		const PEAK_BLOCKS = [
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
		function isPeakAt(ms) {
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
		function nextChangeAt(ms) {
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
		function windowStateAt(ms) {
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
		function formatRemaining(ms) {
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

		// ---------- src/client.js ----------
		/**
		 * dsh-discount-badge — browser half.
		 *
		 * Draws one small pill at the left of the conversation header, beside the
		 * session title:
		 *
		 * - green, with `50% off · 18h 54m left`, while DeepSeek's off-peak rate runs;
		 * - grey, with `Peak hours · 29m to 50% off`, while a full-price block runs.
		 *
		 * The wording comes from the Client locale service (English is supplied for
		 * each locale), and the colours come from the host theme tokens, so the badge
		 * follows the app's language, light/dark theme, and font settings. Hovering it
		 * names the exact local time the current rate ends. Nothing is stored and no
		 * request is made: the state is computed from the local clock against the
		 * published UTC billing calendar in `src/schedule.js`.
		 *
		 * `scripts/build-client.mjs` concatenates this file after `src/schedule.js`
		 * into the lazy-CJS bundle `lib/client.js` that the Web boot loads, so the
		 * plain functions above are in scope here and `require` is the boot's module
		 * table: React comes from the page, no duplicate copy is installed.
		 */

		const React = require('react')
		const h = React.createElement

		/** Locale namespace owned by this plugin. */
		const NS = 'discount-badge'

		/** Id of the owned `<style>` element. */
		const STYLE_ID = 'dsh-discount-badge-style'

		/** English strings. */
		const en = {
		  discount: '50% off',
		  peak: 'Peak hours',
		  left: 'left',
		  toOff: 'to 50% off',
		  tipOn: 'Half price until',
		  tipOff: 'Peak hours until',
		}

		/**
		 * The badge stylesheet.
		 *
		 * Every colour is a theme token, so light and dark themes come for free. The
		 * tint and the deep-green label need `color-mix()`; without it the pill keeps
		 * the theme's primary label colour, because saturated green on a pale green
		 * tint is about 2:1 in the light theme — legible as a dot, unreadable as text.
		 * `.dsdb-more` is a word, not a number, so the pill keeps its full width and
		 * lets the session title truncate instead.
		 */
		const STYLE_TEXT = `
		.dsdb-pill {
		  box-sizing: border-box;
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  flex: 0 0 auto;
		  height: 22px;
		  margin-inline-end: 8px;
		  padding: 0 9px;
		  border: 1px solid var(--dsw-alias-border-l1);
		  border-radius: 999px;
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-secondary);
		  font-size: 11px;
		  font-weight: 500;
		  line-height: 1;
		  letter-spacing: 0.2px;
		  white-space: nowrap;
		  user-select: none;
		}
		.dsdb-pill[data-on] {
		  border-color: var(--dsw-alias-state-success-primary);
		  color: var(--dsw-alias-label-primary);
		}
		.dsdb-dot {
		  flex: 0 0 auto;
		  width: 6px;
		  height: 6px;
		  border-radius: 50%;
		  background: currentColor;
		}
		.dsdb-sep {
		  opacity: 0.4;
		}
		.dsdb-time {
		  font-variant-numeric: tabular-nums;
		}
		.dsdb-more {
		  opacity: 0.7;
		}
		@supports (background: color-mix(in srgb, red 10%, transparent)) {
		  .dsdb-pill[data-on] {
		    border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 40%, transparent);
		    background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent);
		    color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, var(--dsw-alias-label-primary));
		  }
		  .dsdb-pill[data-on] .dsdb-dot {
		    background: var(--dsw-alias-state-success-primary);
		    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-state-success-primary) 22%, transparent);
		  }
		}
		`

		/**
		 * Translate one key, falling back to English when the active locale does not
		 * supply it — a raw key in the header would look broken, and a locale the
		 * bundle does not know must still read as prose.
		 * @param {((key: string) => string) | undefined} t - the bound translator.
		 * @param {string} key - the string key.
		 * @returns {string} the label to render.
		 */
		function translateWith(t, key) {
		  if (typeof t === 'function') {
		    const value = t(key)
		    if (typeof value === 'string' && value !== '' && value !== key) return value
		  }
		  return en[key] ?? key
		}

		/**
		 * The local wall-clock time of the next rate change, for the tooltip: a
		 * countdown alone leaves the reader converting minutes to a clock time, and
		 * the rate windows are defined in UTC, not in the reader's zone.
		 * @param {number} ms - epoch milliseconds.
		 * @returns {string} a localized clock time such as `04:30` or `04:30 AM`.
		 */
		function clockAt(ms) {
		  try {
		    return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
		  } catch {
		    return ''
		  }
		}

		/**
		 * The badge itself.
		 * @param {{ t?: (key: string) => string }} props - `t` comes from the slot's
		 *   `locale` seat, and is absent only outside that seat.
		 * @returns {import('react').ReactElement} the pill.
		 */
		function DiscountBadge({ t }) {
		  const [now, setNow] = React.useState(() => Date.now())

		  React.useEffect(() => {
		    // The label changes once a minute, so wake just past each minute boundary
		    // instead of ticking every second. A throttled or sleeping tab re-reads the
		    // clock on its next scheduled wake, so the shown minute is at most one
		    // wake late and the flip lands on the block edge.
		    let timer = 0
		    let cancelled = false
		    const arm = () => {
		      timer = setTimeout(() => {
		        if (cancelled) return
		        setNow(Date.now())
		        arm()
		      }, MINUTE - (Date.now() % MINUTE) + 40)
		    }
		    arm()
		    return () => {
		      cancelled = true
		      clearTimeout(timer)
		    }
		  }, [])

		  const translate = (key) => translateWith(t, key)
		  const state = windowStateAt(now)
		  const time = formatRemaining(state.remainingMs)
		  const label = translate(state.discount ? 'discount' : 'peak')
		  const suffix = translate(state.discount ? 'left' : 'toOff')
		  const tip = translate(state.discount ? 'tipOn' : 'tipOff')
		  const endsAt = clockAt(state.until)

		  return h(
		    'span',
		    {
		      className: 'dsdb-pill',
		      'data-on': state.discount ? '' : undefined,
		      title: endsAt === '' ? tip : `${tip} ${endsAt}`,
		    },
		    h('span', { className: 'dsdb-dot', 'aria-hidden': 'true' }),
		    h('span', { dir: 'auto' }, label),
		    h('span', { className: 'dsdb-sep', 'aria-hidden': 'true' }, '·'),
		    h('span', { className: 'dsdb-time' }, time),
		    h('span', { className: 'dsdb-more', dir: 'auto' }, suffix),
		  )
		}

		/** Browser plugin name, used by module-graph diagnostics. */
		const name = 'discount-badge'

		/** Client services the badge needs: the header seat and the locale registry. */
		const inject = ['slots', 'locale']

		/**
		 * Cordis entry point for the browser half.
		 * @param {import('@deepseek-ai/cordis').Context} ctx - browser plugin context.
		 */
		function apply(ctx) {
		  ctx.effect(() => {
		    const doc = globalThis.document
		    if (doc === undefined || doc.head === null) return () => {}
		    for (const stale of doc.querySelectorAll(`#${STYLE_ID}`)) stale.remove()
		    const style = doc.createElement('style')
		    style.id = STYLE_ID
		    style.textContent = STYLE_TEXT
		    doc.head.appendChild(style)
		    return () => style.remove()
		  }, 'discount-badge: stylesheet')

		  // Registered per locale rather than as a full record. The fallback locale
		  // deliberately uses English too, since the bundle has one dictionary.
		  ctx.effect(() => {
		    const undoEn = ctx.locale.register(NS, 'en', en)
		    const undoFallback = ctx.locale.register(NS, 'fa', en)
		    return () => {
		      undoFallback()
		      undoEn()
		    }
		  }, 'discount-badge: strings')

		  ctx.slots.inject('conversation.header.leading', () =>
		    ctx.slots.register(
		      {
		        name: 'conversation.header.leading',
		        // The renderer synthesizes the namespace-bound `t` seat from this, so a
		        // language switch re-renders the pill with the new language.
		        locale: NS,
		      },
		      DiscountBadge,
		    ),
		  )
		}
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
