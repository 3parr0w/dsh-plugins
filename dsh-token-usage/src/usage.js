/**
 * Pure, replay-only token accounting for one session.
 *
 * The fold mirrors DSH's own durable `tokenUsage` unit: provider usage is
 * sampled from settled assistant attempts/messages, a later sample for the
 * same attempt replaces its earlier streaming sample, and a retry starts a new
 * billed attempt. This unit keeps those same samples but attributes every
 * sample to the provider/model route recorded by the request header (or by the
 * settled assistant message itself) and aggregates per route.
 *
 * No event is invented, estimated, or read from anywhere except the committed
 * Session log that the projection registry feeds into `applyTokenUsageEvent`.
 */

/** The projection key shared by the Host definition and the Client view. */
export const TOKEN_USAGE_PROJECTION_KEY = 'viewBe2bc498TokenUsageByModel'

/** Bump when the state shape or fold semantics change. */
export const TOKEN_USAGE_STATE_VERSION = 2

const UNKNOWN_ROUTE = Object.freeze({ provider: '', model: '' })

/**
 * @typedef {{ provider: string, model: string }} TokenRoute
 * @typedef {{ inputTokens: number, outputTokens: number, cacheReadTokens: number, cacheWriteTokens: number }} UsageBuckets
 * @typedef {TokenRoute & UsageBuckets} ModelUsage
 * @typedef {{ day: string, models: ModelUsage[] }} DayUsage
 * @typedef {{ models: ModelUsage[], days: DayUsage[] }} TokenUsageView
 * @typedef {{ provider: string, model: string, turn: number, step: number, day: string, buckets: UsageBuckets } | null} LastSample
 * @typedef {{ route: TokenRoute | null, last: LastSample, view: TokenUsageView }} TokenUsageState
 */

const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)

const isCount = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isIndex = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const dayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Tehran', calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
})

function isDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// SessionEvent.time is the committed event timestamp; stream chunk times and
// replay wall-clock time must not assign usage to a different accounting day.
function eventDay(event) {
  if (typeof event.time !== 'number' || !Number.isFinite(event.time)
    || !Number.isFinite(new Date(event.time).getTime())) return ''
  const parts = Object.fromEntries(dayFormatter.formatToParts(event.time).map(part => [part.type, part.value]))
  const day = `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`
  return isDay(day) ? day : ''
}

/**
 * Validate and detach one provider usage record. Optional cache buckets follow
 * DSH's tokenUsage convention: an omitted bucket contributes zero.
 *
 * @param {unknown} value
 * @returns {UsageBuckets | undefined}
 */
export function normalizeUsage(value) {
  if (!isRecord(value)) return undefined
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = value
  if (!isCount(inputTokens) || !isCount(outputTokens)) return undefined
  const cacheRead = cacheReadTokens === undefined ? 0 : cacheReadTokens
  const cacheWrite = cacheWriteTokens === undefined ? 0 : cacheWriteTokens
  if (!isCount(cacheRead) || !isCount(cacheWrite)) return undefined
  return { inputTokens, outputTokens, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite }
}

/**
 * Validate a provider/model route only when both recorded names are present.
 *
 * @param {unknown} value
 * @returns {TokenRoute | undefined}
 */
function normalizeRoute(value) {
  if (!isRecord(value)) return undefined
  const { provider, model } = value
  if (typeof provider !== 'string' || provider.length === 0) return undefined
  if (typeof model !== 'string' || model.length === 0) return undefined
  return { provider, model }
}

function sameRoute(left, right) {
  return left !== null && left !== undefined
    && left.provider === right.provider && left.model === right.model
}

function sameBuckets(left, right) {
  return left.inputTokens === right.inputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
}

function allZero(buckets) {
  return buckets.inputTokens === 0
    && buckets.outputTokens === 0
    && buckets.cacheReadTokens === 0
    && buckets.cacheWriteTokens === 0
}

/**
 * Initial state for a new Session cell.
 *
 * @returns {TokenUsageState}
 */
export function createTokenUsageState() {
  return { route: null, last: null, view: { models: [], days: [] } }
}

/**
 * Record the latest logged request route. A route-only change keeps the exact
 * view reference so the projection registry's Object.is gate publishes no
 * spurious Client update.
 *
 * @param {TokenUsageState} state
 * @param {TokenRoute | undefined} route
 * @returns {TokenUsageState}
 */
function withRoute(state, route) {
  if (route === undefined || sameRoute(state.route, route)) return state
  return { ...state, route }
}

/**
 * Add (direction 1) or subtract (direction -1) one sample on one model row.
 * A row that a replacement reduces to all zeroes is removed: that provisional
 * sample was not part of the attempt's final recorded consumption.
 *
 * @param {readonly ModelUsage[]} models
 * @param {TokenRoute} route
 * @param {UsageBuckets} buckets
 * @param {1 | -1} direction
 * @returns {readonly ModelUsage[]}
 */
function adjustModel(models, route, buckets, direction) {
  const index = models.findIndex(row => row.provider === route.provider && row.model === route.model)
  if (index < 0) {
    if (direction < 0) {
      throw new Error('token usage fold: replacement sample has no previous model row')
    }
    return [...models, {
      provider: route.provider,
      model: route.model,
      ...buckets,
    }]
  }
  const current = models[index]
  const next = {
    provider: current.provider,
    model: current.model,
    inputTokens: current.inputTokens + direction * buckets.inputTokens,
    outputTokens: current.outputTokens + direction * buckets.outputTokens,
    cacheReadTokens: current.cacheReadTokens + direction * buckets.cacheReadTokens,
    cacheWriteTokens: current.cacheWriteTokens + direction * buckets.cacheWriteTokens,
  }
  if (!isCount(next.inputTokens) || !isCount(next.outputTokens)
    || !isCount(next.cacheReadTokens) || !isCount(next.cacheWriteTokens)) {
    throw new Error('token usage fold: token totals are not non-negative safe integers')
  }
  if (direction < 0 && allZero(next)) {
    return [...models.slice(0, index), ...models.slice(index + 1)]
  }
  const updated = [...models]
  updated[index] = next
  return updated
}

function adjustDay(days, day, route, buckets, direction) {
  if (day === '') return days
  const index = days.findIndex(row => row.day === day)
  const models = adjustModel(index < 0 ? [] : days[index].models, route, buckets, direction)
  if (index < 0) return [...days, { day, models }]
  if (models.length === 0) return [...days.slice(0, index), ...days.slice(index + 1)]
  const updated = [...days]
  updated[index] = { day, models }
  return updated
}

/**
 * Fold one durable usage sample into the per-model rows, replacing the prior
 * streaming sample of the same turn/step attempt exactly once.
 *
 * @param {TokenUsageState} state
 * @param {number} turn
 * @param {number} step
 * @param {TokenRoute} route
 * @param {UsageBuckets} buckets
 * @param {string} day
 * @returns {TokenUsageState}
 */
function applySample(state, turn, step, route, buckets, day) {
  const previous = state.last
  const sameAttempt = previous !== null && previous.turn === turn && previous.step === step
  // Replacement samples retain the original attempt's day, even across midnight
  // or when that original timestamp was absent. Retries reset last separately.
  if (sameAttempt) day = previous.day
  if (sameAttempt
    && previous.provider === route.provider
    && previous.model === route.model
    && sameBuckets(previous.buckets, buckets)) {
    return state
  }

  let models = state.view.models
  let days = state.view.days
  if (sameAttempt) {
    models = adjustModel(models, previous, previous.buckets, -1)
    days = adjustDay(days, previous.day, previous, previous.buckets, -1)
  }
  models = adjustModel(models, route, buckets, 1)
  days = adjustDay(days, day, route, buckets, 1)

  return {
    ...state,
    last: { provider: route.provider, model: route.model, turn, step, day, buckets },
    view: { models, days },
  }
}

/**
 * The last usage chunk embedded in an assistant stream, if any.
 *
 * @param {unknown} stream
 * @returns {UsageBuckets | undefined}
 */
function lastStreamUsage(stream) {
  if (!Array.isArray(stream)) return undefined
  for (let index = stream.length - 1; index >= 0; index--) {
    const record = stream[index]
    if (!isRecord(record) || record.type !== 'chunk') continue
    const chunk = record.chunk
    if (!isRecord(chunk) || chunk.type !== 'usage') continue
    return normalizeUsage(chunk.usage)
  }
  return undefined
}

/**
 * The one sample a settled assistant event carries, preferring its explicit
 * durable usage field to the last stream sample (the same precedence as the
 * shipped tokenUsage fold).
 *
 * @param {any} event
 * @returns {UsageBuckets | undefined}
 */
function assistantUsage(event) {
  const data = isRecord(event.data) ? event.data : {}
  if (event.type === 'assistant/message' && data.usage !== undefined) {
    return normalizeUsage(data.usage)
  }
  return lastStreamUsage(data.stream)
}

/**
 * Pure projection transition. Unrelated events return the same state reference.
 *
 * @param {TokenUsageState} state
 * @param {any} event
 * @returns {TokenUsageState}
 */
export function applyTokenUsageEvent(state, event) {
  if (!isRecord(event) || typeof event.type !== 'string') return state

  switch (event.type) {
    case 'request/header': {
      const header = isRecord(event.data?.header) ? event.data.header : undefined
      const config = header !== undefined && isRecord(header.config) ? header.config : undefined
      return withRoute(state, normalizeRoute(config))
    }
    case 'request/context':
      return withRoute(state, normalizeRoute(event.data))
    case 'llm/retry-started': {
      const data = isRecord(event.data) ? event.data : undefined
      if (data === undefined || state.last === null) return state
      return state.last.turn === data.turn && state.last.step === data.step
        ? { ...state, last: null }
        : state
    }
    case 'assistant/attempt': {
      const buckets = assistantUsage(event)
      if (buckets === undefined) return state
      const data = isRecord(event.data) ? event.data : {}
      const route = state.route ?? UNKNOWN_ROUTE
      return applySample(state, data.turn, data.step, route, buckets, eventDay(event))
    }
    case 'assistant/message': {
      const data = isRecord(event.data) ? event.data : {}
      const message = isRecord(data.message) ? data.message : undefined
      const source = message !== undefined && isRecord(message.source) ? message.source : undefined
      const recordedRoute = normalizeRoute(source)
      const route = recordedRoute ?? state.route ?? UNKNOWN_ROUTE
      let next = recordedRoute === undefined ? state : withRoute(state, recordedRoute)
      const buckets = assistantUsage(event)
      if (buckets === undefined) return next
      next = applySample(next, data.turn, data.step, route, buckets, eventDay(event))
      return next
    }
    default:
      return state
  }
}

function schemaError(label, detail) {
  return new Error(`token usage ${label} is invalid: ${detail}`)
}

function assert(condition, label, detail) {
  if (!condition) throw schemaError(label, detail)
}

function parseRoute(value, label) {
  assert(isRecord(value), label, 'route must be an object')
  const { provider, model } = value
  assert(typeof provider === 'string' && provider.length > 0, label, 'provider must be a non-empty string')
  assert(typeof model === 'string' && model.length > 0, label, 'model must be a non-empty string')
  return { provider, model }
}

function parseBuckets(value, label) {
  assert(isRecord(value), label, 'buckets must be an object')
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = value
  for (const [name, count] of Object.entries({ inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens })) {
    assert(isCount(count), label, `${name} must be a non-negative safe integer`)
  }
  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens }
}

function parseModelUsage(value, label) {
  assert(isRecord(value), label, 'row must be an object')
  assert(typeof value.provider === 'string', label, 'provider must be a string')
  assert(typeof value.model === 'string', label, 'model must be a string')
  return {
    provider: value.provider,
    model: value.model,
    ...parseBuckets(value, `${label} buckets`),
  }
}

/**
 * Validate and detach a Client wire value.
 *
 * @param {unknown} value
 * @returns {TokenUsageView}
 */
export function parseTokenUsageView(value) {
  const label = 'view'
  assert(isRecord(value), label, 'view must be an object')
  assert(Array.isArray(value.models), label, 'models must be an array')
  assert(Array.isArray(value.days), label, 'days must be an array')
  const seenDays = new Set()
  return {
    models: value.models.map((row, index) => parseModelUsage(row, `${label}.models[${index}]`)),
    days: value.days.map((row, index) => {
      const dayLabel = `${label}.days[${index}]`
      assert(isRecord(row), dayLabel, 'day row must be an object')
      assert(isDay(row.day), dayLabel, 'day must be a Gregorian YYYY-MM-DD date')
      assert(!seenDays.has(row.day), dayLabel, 'day must be unique')
      seenDays.add(row.day)
      assert(Array.isArray(row.models), dayLabel, 'models must be an array')
      return { day: row.day, models: row.models.map((model, modelIndex) => parseModelUsage(model, `${dayLabel}.models[${modelIndex}]`)) }
    }),
  }
}

/**
 * Validate and detach a persisted projection state.
 *
 * @param {unknown} value
 * @returns {TokenUsageState}
 */
export function parseTokenUsageState(value) {
  const label = 'state'
  assert(isRecord(value), label, 'state must be an object')
  const route = value.route === null ? null : parseRoute(value.route, `${label}.route`)
  let last = null
  if (value.last !== null) {
    const sample = value.last
    assert(isRecord(sample), `${label}.last`, 'last sample must be an object or null')
    assert(isIndex(sample.turn), `${label}.last`, 'turn must be a non-negative safe integer')
    assert(isIndex(sample.step), `${label}.last`, 'step must be a non-negative safe integer')
    assert(typeof sample.provider === 'string', `${label}.last`, 'provider must be a string')
    assert(typeof sample.model === 'string', `${label}.last`, 'model must be a string')
    assert(sample.day === '' || isDay(sample.day), `${label}.last`, 'day must be empty or a Gregorian YYYY-MM-DD date')
    last = {
      provider: sample.provider,
      model: sample.model,
      turn: sample.turn,
      step: sample.step,
      day: sample.day,
      buckets: parseBuckets(sample.buckets, `${label}.last.buckets`),
    }
  }
  return { route, last, view: parseTokenUsageView(value.view) }
}

function schema(parse) {
  return {
    parse,
    safeParse(value) {
      try {
        return { success: true, data: parse(value) }
      } catch (error) {
        return { success: false, error }
      }
    },
  }
}

/** State validator consumed by DSH's built-in projection checkpoint cache. */
export const tokenUsageStateSchema = schema(parseTokenUsageState)

/** Wire validator consumed by every DSH projection carrier. */
export const tokenUsageViewSchema = schema(parseTokenUsageView)
