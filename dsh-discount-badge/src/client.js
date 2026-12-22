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
export const name = 'discount-badge'

/** Client services the badge needs: the header seat and the locale registry. */
export const inject = ['slots', 'locale']

/**
 * Cordis entry point for the browser half.
 * @param {import('@deepseek-ai/cordis').Context} ctx - browser plugin context.
 */
export function apply(ctx) {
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
