/**
 * Logic tests for dsh-qa-free-model.
 *
 * These run the plugin against a fake Host composition: they prove the decision
 * rules (preset filter, existing choice, catalog fallback, caching) but not the
 * real Cordis wiring, which only an installed profile exercises.
 *
 *   node test/plugin.test.mjs
 */

import assert from 'node:assert/strict'
import { apply } from '../index.js'

/** Minimal Host stand-in: service lookup plus an emit-able listener table. */
function fakeHost(services) {
  const listeners = new Map()
  const ctx = {
    get: (name) => services[name],
    on: (event, listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener])
      return () => {}
    },
  }
  const emit = async (event, ...args) => {
    for (const listener of listeners.get(event) ?? []) await listener(...args)
  }
  return { ctx, emit }
}

/** A live Agent stand-in recording every selection. */
function fakeAgent(id, { current } = {}) {
  const selections = []
  return {
    id,
    ctx: { agentScope: id },
    model: {
      current: () => current,
      select: async (selection) => {
        selections.push(selection)
      },
    },
    selections,
  }
}

/** Services for one scenario. */
function scenario({ preset = 'qa', choice, catalog = {} } = {}) {
  const selections = []
  const session = { id: 'session-1' }
  const agent = fakeAgent('session-1')
  agent.model.select = async (selection) => {
    selections.push(selection)
  }
  const services = {
    agents: { get: (id) => (id === 'session-1' ? agent : undefined) },
    agentPresets: {
      composedPreset: () => preset ?? undefined,
      presetForSession: () => preset ?? null,
    },
    sessions: { get: () => session },
    sessionProjections: {
      getProjections: () => ({ modelSelection: { pending: choice?.pending, lastUsed: choice?.lastUsed } }),
    },
    llm: {
      isModelInCatalog: async (provider, model) => {
        if (catalog.error) throw Object.assign(new Error('catalog unavailable'), { code: 'CATALOG' })
        return Boolean(catalog.models?.includes(model))
      },
    },
  }
  return { services, agent, selections }
}

/** Let the detached work finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 40))

const tests = []
const test = (name, run) => tests.push({ name, run })

test('selects the first candidate the catalog holds for a fresh QA Session', async () => {
  const { services, agent, selections } = scenario({
    catalog: { models: ['meta/muse-ember-1.1:free'] },
  })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', provider: 'openrouter', models: ['nvidia/x:free', 'meta/muse-ember-1.1:free'], log: false })
  await host.emit('agent/created', { agent, source: 'startup' })
  await settle()
  assert.deepEqual(selections, [{ provider: 'openrouter', model: 'meta/muse-ember-1.1:free' }])
})

test('ignores a Session on another preset', async () => {
  const { services, agent, selections } = scenario({ preset: 'standard', catalog: { models: ['nvidia/x:free'] } })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], log: false })
  await host.emit('agent/created', { agent, source: 'startup' })
  await settle()
  assert.deepEqual(selections, [])
})

test('keeps a model the Session already chose', async () => {
  const { services, agent, selections } = scenario({
    choice: { lastUsed: { provider: 'deepseek-account', model: 'deepseek-flash' } },
    catalog: { models: ['nvidia/x:free'] },
  })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], log: false })
  await host.emit('agent/created', { agent, source: 'resume' })
  await settle()
  assert.deepEqual(selections, [])
})

test('leaves the default when the catalog holds no candidate', async () => {
  const { services, agent, selections } = scenario({ catalog: { models: ['paid/model'] } })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], log: false })
  await host.emit('agent/created', { agent, source: 'startup' })
  await settle()
  assert.deepEqual(selections, [])
})

test('falls back to the first candidate when the catalog read fails', async () => {
  const { services, agent, selections } = scenario({ catalog: { error: true } })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], log: false })
  await host.emit('agent/created', { agent, source: 'startup' })
  await settle()
  assert.deepEqual(selections, [{ provider: 'openrouter', model: 'nvidia/x:free' }])
})

test('a preset committed before the first turn selects too', async () => {
  const { services, agent, selections } = scenario({ catalog: { models: ['nvidia/x:free'] } })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], log: false })
  await host.emit('agent-preset/selected', 'session-1', 'qa')
  await settle()
  assert.deepEqual(selections, [{ provider: 'openrouter', model: 'nvidia/x:free' }])
})

test('records a configured reasoning effort', async () => {
  const { services, agent, selections } = scenario({ catalog: { models: ['nvidia/x:free'] } })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], reasoningEffort: 'high', log: false })
  await host.emit('agent/created', { agent, source: 'startup' })
  await settle()
  assert.deepEqual(selections, [{ provider: 'openrouter', model: 'nvidia/x:free', reasoningEffort: 'high' }])
})

test('enabled: false registers nothing', async () => {
  const { services, agent, selections } = scenario({ catalog: { models: ['nvidia/x:free'] } })
  const host = fakeHost(services)
  apply(host.ctx, { presetId: 'qa', models: ['nvidia/x:free'], enabled: false, log: false })
  await host.emit('agent/created', { agent, source: 'startup' })
  await settle()
  assert.deepEqual(selections, [])
})

let failed = 0
for (const { name, run } of tests) {
  try {
    await run()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed += 1
    console.error(`FAIL ${name}`)
    console.error(error)
  }
}
if (failed > 0) {
  console.error(`\n${failed} of ${tests.length} tests failed`)
  process.exit(1)
}
console.log(`\n${tests.length} tests passed`)
