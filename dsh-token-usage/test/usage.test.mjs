import test from 'node:test'
import assert from 'node:assert/strict'

import {
  TOKEN_USAGE_PROJECTION_KEY,
  TOKEN_USAGE_STATE_VERSION,
  applyTokenUsageEvent,
  createTokenUsageState,
  parseTokenUsageState,
  parseTokenUsageView,
} from '../src/usage.js'
import { tokenUsageByModelProjection } from '../src/projection.js'
import { apply as applyHost, inject as hostInject } from '../index.js'
import { sortSessionEntries } from '../src/client.js'

const route = (provider, model) => ({ provider, model })
const buckets = (inputTokens, outputTokens, cacheReadTokens = 0, cacheWriteTokens = 0) => ({
  inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens,
})
const usageStream = usage => [{ type: 'chunk', time: 1, chunk: { type: 'usage', usage } }]
const requestHeader = (provider, model) => ({
  type: 'request/header',
  seq: 1,
  time: 1,
  data: { header: { config: { provider, model } }, reason: 'initial' },
})
const attempt = (turn, step, usage) => ({
  type: 'assistant/attempt',
  seq: 2,
  time: 2,
  data: { turn, step, stream: usage === undefined ? [] : usageStream(usage) },
})
const message = (turn, step, provider, model, usage, streamUsage) => ({
  type: 'assistant/message',
  seq: 3,
  time: 3,
  data: {
    turn,
    step,
    message: { role: 'assistant', source: { kind: 'model', provider, model }, content: [] },
    stream: streamUsage === undefined ? [] : usageStream(streamUsage),
    ...(usage === undefined ? {} : { usage }),
  },
})
const retryStarted = (turn, step) => ({
  type: 'llm/retry-started',
  seq: 4,
  time: 4,
  data: { retryId: 'r', turn, step, retry: 1 },
})

const fold = events => events.reduce(applyTokenUsageEvent, createTokenUsageState())
const rows = state => state.view.models

test('projection key and state version are stable and namespaced', () => {
  assert.equal(TOKEN_USAGE_PROJECTION_KEY, 'viewBe2bc498TokenUsageByModel')
  assert.equal(TOKEN_USAGE_STATE_VERSION, 2)
  assert.equal(tokenUsageByModelProjection.key, TOKEN_USAGE_PROJECTION_KEY)
  assert.equal(tokenUsageByModelProjection.stateVersion, TOKEN_USAGE_STATE_VERSION)
})

test('empty state exposes an empty model list', () => {
  const state = createTokenUsageState()
  assert.deepEqual(state, { route: null, last: null, view: { models: [], days: [] } })
})

test('one model aggregates input, output, cache read and cache write', () => {
  const state = fold([
    requestHeader('deepseek', 'deepseek-chat'),
    message(1, 1, 'deepseek', 'deepseek-chat', { inputTokens: 100, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 10 }),
  ])
  assert.deepEqual(rows(state), [{
    provider: 'deepseek',
    model: 'deepseek-chat',
    inputTokens: 100,
    outputTokens: 20,
    cacheReadTokens: 30,
    cacheWriteTokens: 10,
  }])
})

test('each used model has its own row and changing the route does not alter earlier usage', () => {
  const state = fold([
    requestHeader('deepseek', 'deepseek-chat'),
    message(1, 1, 'deepseek', 'deepseek-chat', { inputTokens: 10, outputTokens: 2 }),
    requestHeader('deepseek', 'deepseek-reasoner'),
    message(1, 2, 'deepseek', 'deepseek-reasoner', { inputTokens: 20, outputTokens: 3, cacheReadTokens: 4 }),
    message(2, 1, 'deepseek', 'deepseek-chat', { inputTokens: 5, outputTokens: 1 }),
  ])
  assert.deepEqual(rows(state), [
    { provider: 'deepseek', model: 'deepseek-chat', inputTokens: 15, outputTokens: 3, cacheReadTokens: 0, cacheWriteTokens: 0 },
    { provider: 'deepseek', model: 'deepseek-reasoner', inputTokens: 20, outputTokens: 3, cacheReadTokens: 4, cacheWriteTokens: 0 },
  ])
})

test('the same model through different providers stays separately attributable', () => {
  const state = fold([
    requestHeader('provider-a', 'same-model'),
    message(1, 1, 'provider-a', 'same-model', { inputTokens: 1, outputTokens: 2 }),
    requestHeader('provider-b', 'same-model'),
    message(1, 2, 'provider-b', 'same-model', { inputTokens: 3, outputTokens: 4 }),
  ])
  assert.deepEqual(rows(state).map(row => [row.provider, row.model, row.inputTokens]), [
    ['provider-a', 'same-model', 1],
    ['provider-b', 'same-model', 3],
  ])
})

test('failed attempts with usage and the retry with usage are both counted', () => {
  const state = fold([
    requestHeader('deepseek', 'deepseek-chat'),
    attempt(1, 1, { inputTokens: 10, outputTokens: 1, cacheReadTokens: 2 }),
    retryStarted(1, 1),
    message(1, 1, 'deepseek', 'deepseek-chat', { inputTokens: 12, outputTokens: 3 }),
  ])
  assert.deepEqual(rows(state), [{
    provider: 'deepseek', model: 'deepseek-chat',
    inputTokens: 22, outputTokens: 4, cacheReadTokens: 2, cacheWriteTokens: 0,
  }])
})

test('a final message replaces the streaming sample of the same attempt', () => {
  const state = fold([
    requestHeader('deepseek', 'deepseek-chat'),
    attempt(1, 1, { inputTokens: 10, outputTokens: 1 }),
    message(1, 1, 'deepseek', 'deepseek-chat', { inputTokens: 12, outputTokens: 3 }),
  ])
  assert.deepEqual(rows(state), [{
    provider: 'deepseek', model: 'deepseek-chat',
    inputTokens: 12, outputTokens: 3, cacheReadTokens: 0, cacheWriteTokens: 0,
  }])
})

test('a replacement sample clears a provisional row when the attributed route changes', () => {
  const state = fold([
    requestHeader('p-a', 'm-a'),
    attempt(1, 1, { inputTokens: 10, outputTokens: 1 }),
    message(1, 1, 'p-b', 'm-b', { inputTokens: 12, outputTokens: 3 }),
  ])
  assert.deepEqual(rows(state), [{
    provider: 'p-b', model: 'm-b',
    inputTokens: 12, outputTokens: 3, cacheReadTokens: 0, cacheWriteTokens: 0,
  }])
})

test('a message without explicit usage uses the last embedded stream sample', () => {
  const state = fold([
    requestHeader('p', 'm'),
    message(1, 1, 'p', 'm', undefined, { inputTokens: 7, outputTokens: 8, cacheReadTokens: 9, cacheWriteTokens: 1 }),
  ])
  assert.deepEqual(rows(state), [{
    provider: 'p', model: 'm',
    inputTokens: 7, outputTokens: 8, cacheReadTokens: 9, cacheWriteTokens: 1,
  }])
})

test('duplicate identical sample for one attempt is ignored without a new state', () => {
  const first = fold([
    requestHeader('p', 'm'),
    message(1, 1, 'p', 'm', { inputTokens: 1, outputTokens: 2 }),
  ])
  const second = applyTokenUsageEvent(first, message(1, 1, 'p', 'm', { inputTokens: 1, outputTokens: 2 }))
  assert.equal(second, first)
  assert.deepEqual(rows(second)[0].inputTokens, 1)
})

test('two distinct steps with equal usage each count', () => {
  const state = fold([
    requestHeader('p', 'm'),
    message(1, 1, 'p', 'm', { inputTokens: 1, outputTokens: 2 }),
    message(1, 2, 'p', 'm', { inputTokens: 1, outputTokens: 2 }),
  ])
  assert.equal(rows(state)[0].inputTokens, 2)
  assert.equal(rows(state)[0].outputTokens, 4)
})

test('route-only events change state without changing the view reference', () => {
  const before = createTokenUsageState()
  const after = applyTokenUsageEvent(before, requestHeader('p', 'm'))
  assert.notEqual(after, before)
  assert.equal(after.view, before.view)
  assert.equal(after.route.provider, 'p')
  assert.equal(after.route.model, 'm')
})

test('unrelated events preserve the state reference', () => {
  const before = createTokenUsageState()
  for (const type of ['turn/start', 'step/start', 'turn/end', 'step/end', 'tool/call']) {
    assert.equal(applyTokenUsageEvent(before, { type, data: {} }), before)
  }
})

test('usage without any recorded route is retained as an unknown-model row', () => {
  const state = fold([
    message(1, 1, undefined, undefined, { inputTokens: 4, outputTokens: 5 }),
  ])
  assert.deepEqual(rows(state), [{
    provider: '', model: '', inputTokens: 4, outputTokens: 5, cacheReadTokens: 0, cacheWriteTokens: 0,
  }])
})

test('an attempt uses the latest logged route when its message has not settled', () => {
  const state = fold([
    requestHeader('p', 'm'),
    attempt(1, 1, { inputTokens: 4, outputTokens: 1 }),
  ])
  assert.equal(rows(state)[0].provider, 'p')
  assert.equal(rows(state)[0].model, 'm')
})

test('invalid recorded counts are ignored rather than coerced', () => {
  const start = fold([requestHeader('p', 'm')])
  for (const usage of [
    undefined, null, {}, { inputTokens: -1, outputTokens: 0 },
    { inputTokens: 1.5, outputTokens: 0 }, { inputTokens: 1, outputTokens: 0, cacheReadTokens: -2 },
    { inputTokens: '1', outputTokens: 0 },
  ]) {
    assert.equal(applyTokenUsageEvent(start, message(1, 1, 'p', 'm', usage)), start)
  }
})

test('state and view schemas validate and detach durable JSON values', () => {
  const state = fold([
    requestHeader('p', 'm'),
    message(1, 1, 'p', 'm', { inputTokens: 3, outputTokens: 4 }),
  ])
  const restored = parseTokenUsageState(JSON.parse(JSON.stringify(state)))
  assert.deepEqual(restored, state)
  assert.notEqual(restored, state)
  assert.notEqual(restored.view, state.view)
  assert.deepEqual(parseTokenUsageView(JSON.parse(JSON.stringify(state.view))), state.view)
  assert.equal(tokenUsageByModelProjection.wire.view(restored), restored.view)
})

test('schemas reject malformed state or views', () => {
  assert.equal(tokenUsageByModelProjection.stateSchema.safeParse({ route: null, last: null, view: { models: [{}] } }).success, false)
  assert.equal(tokenUsageByModelProjection.wire.viewSchema.safeParse({ models: [{ provider: 'p', model: 'm', inputTokens: -1, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }] }).success, false)
  assert.throws(() => parseTokenUsageView(null))
})

const at = (event, time) => ({ ...event, time: typeof time === 'string' ? Date.parse(time) : time })

test('daily buckets use the committed timestamp and Tehran Gregorian midnight', () => {
  const state = fold([
    at(message(1, 1, 'p-a', 'm', buckets(1, 2)), '2026-12-19T20:29:59.999Z'),
    at(message(1, 2, 'p-a', 'm', buckets(3, 4, 5, 6)), '2026-12-19T20:30:00.000Z'),
    at(message(1, 3, 'p-b', 'm', buckets(7, 8)), '2026-12-20T01:00:00.000Z'),
  ])
  assert.deepEqual(state.view.days, [
    { day: '2026-12-19', models: [{ ...route('p-a', 'm'), ...buckets(1, 2) }] },
    { day: '2026-12-20', models: [
      { ...route('p-a', 'm'), ...buckets(3, 4, 5, 6) },
      { ...route('p-b', 'm'), ...buckets(7, 8) },
    ] },
  ])
  assert.equal(state.last.day, '2026-12-20')
})

test('timezone uses historical Tehran daylight saving rather than a fixed offset', () => {
  const state = fold([at(message(1, 1, 'p', 'm', buckets(1, 2)), '2021-07-01T20:00:00Z')])
  assert.equal(state.view.days[0].day, '2021-07-02')
})

test('cross-midnight replacement retains original day and removes provisional model', () => {
  const state = fold([
    requestHeader('p-a', 'm-a'),
    at(attempt(1, 1, buckets(10, 1)), '2026-12-19T20:29:00Z'),
    at(message(1, 1, 'p-b', 'm-b', buckets(12, 3)), '2026-12-19T20:31:00Z'),
  ])
  assert.deepEqual(state.view.days, [{ day: '2026-12-19', models: [{ ...route('p-b', 'm-b'), ...buckets(12, 3) }] }])
  assert.equal(state.last.day, '2026-12-19')
  assert.equal(applyTokenUsageEvent(state, at(message(1, 1, 'p-b', 'm-b', buckets(12, 3)), '2026-12-20T22:00:00Z')), state)
})

test('cross-midnight retry keeps both billed attempts in their own days', () => {
  const state = fold([
    requestHeader('p', 'm'),
    at(attempt(1, 1, buckets(10, 1)), '2026-12-19T20:29:00Z'),
    retryStarted(1, 1),
    at(message(1, 1, 'p', 'm', buckets(12, 3)), '2026-12-19T20:31:00Z'),
  ])
  assert.deepEqual(state.view.days.map(row => [row.day, row.models[0].inputTokens]), [
    ['2026-12-19', 10], ['2026-12-20', 12],
  ])
  assert.equal(state.view.models[0].inputTokens, 22)
})

test('missing or invalid timestamps retain totals but never invent a daily bucket', () => {
  for (const time of [undefined, null, '', '2026-12-20', NaN, Infinity, 1e20]) {
    const state = fold([
      { ...attempt(1, 1, buckets(1, 2)), time },
      at(message(1, 1, 'p', 'm', buckets(3, 4)), '2026-12-19T20:31:00Z'),
    ])
    assert.deepEqual(state.view.days, [])
    assert.equal(state.last.day, '')
    assert.equal(state.view.models[0].inputTokens, 3)
  }
  assert.equal(fold([at(message(1, 1, 'p', 'm', buckets(1, 2)), 0)]).view.days[0].day, '1970-01-01')
})

test('daily parsers detach nested rows and reject malformed dates, buckets and last.day', () => {
  const state = fold([at(message(1, 1, 'p', 'm', buckets(3, 4)), '2024-02-29T12:00:00Z')])
  const parsed = parseTokenUsageState(state)
  assert.deepEqual(parsed, state)
  assert.notEqual(parsed.view.days, state.view.days)
  assert.notEqual(parsed.view.days[0], state.view.days[0])
  assert.notEqual(parsed.view.days[0].models[0], state.view.days[0].models[0])
  for (const day of ['', undefined, '2023-02-29', '2024-02-30', '2024-2-29', '1405/09/29']) {
    assert.throws(() => parseTokenUsageView({ models: [], days: [{ day, models: [] }] }))
    if (day !== '') assert.throws(() => parseTokenUsageState({ ...state, last: { ...state.last, day } }))
  }
  assert.throws(() => parseTokenUsageView({ models: [], days: [{ day: '2024-02-29', models: [{}] }] }))
  assert.throws(() => parseTokenUsageView({ models: [], days: [{ day: '2024-02-29', models: null }] }))
  assert.throws(() => parseTokenUsageView({ models: [], days: [null] }))
  assert.throws(() => parseTokenUsageView({ models: [], days: [state.view.days[0], state.view.days[0]] }))
  assert.throws(() => parseTokenUsageView({ models: [] }))
  assert.equal(parseTokenUsageState({ ...state, last: { ...state.last, day: '' } }).last.day, '')
})

const entry = (id, running, activityAt, updatedAt = 0) => ({
  id,
  activityAt,
  summary: { running, updatedAt },
})

test('running sessions come before the stiller sessions, then each group is newest activity first', () => {
  const sorted = sortSessionEntries([
    entry('old-running', true, 100),
    entry('newest-stopped', false, 500),
    entry('new-running', true, 400),
    entry('older-stopped', false, 300),
  ])
  assert.deepEqual(sorted.map(row => row.id), [
    'new-running', 'old-running', 'newest-stopped', 'older-stopped',
  ])
})

test('equal running state and activity keep their catalog order', () => {
  const sorted = sortSessionEntries([
    entry('first', false, 50),
    entry('second', false, 50),
    entry('third', false, 10),
  ])
  assert.deepEqual(sorted.map(row => row.id), ['first', 'second', 'third'])
})

test('the host half awaits one registration of the projection unit', async () => {
  assert.deepEqual(hostInject, ['sessionProjections'])
  let received
  await applyHost({
    sessionProjections: {
      register(definition) {
        received = definition
        return Promise.resolve({})
      },
    },
  })
  assert.equal(received, tokenUsageByModelProjection)
})
