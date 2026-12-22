import assert from 'node:assert/strict'
import {
  ALL_PROVIDERS,
  entriesForProvider,
  modelsForProvider,
  modelsFromSnapshot,
  providersFromEntries,
} from '../src/client.js'

const row = (provider, model, inputTokens = 10) => ({
  provider, model, inputTokens, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 1,
})
const snapshot = {
  values: {
    viewBe2bc498TokenUsageByModel: {
      models: [
        row('nine-router-pro', 'gpt-6.2-sol'),
        row('deepseek-account', 'deepseek-flash'),
        row('nine-router-pro', 'deepseek-flash'),
        { ...row('invalid-provider', 'bad'), inputTokens: '10' },
        { ...row('invalid-model', 'bad'), model: null },
        null,
      ],
    },
  },
}

const allModels = modelsFromSnapshot(snapshot)
assert.deepEqual([...new Set(allModels.map(item => item.provider))], ['nine-router-pro', 'deepseek-account'])
assert.equal(allModels.length, 3)
assert.equal(modelsFromSnapshot({ values: {} }), undefined)
assert.deepEqual(modelsFromSnapshot({ values: { viewBe2bc498TokenUsageByModel: { models: [] } } }), [])

const entries = [
  { id: 'with-usage', usage: allModels },
  { id: 'loading', usage: undefined },
  { id: 'empty', usage: [] },
  { id: 'other', usage: modelsFromSnapshot({
    values: { viewBe2bc498TokenUsageByModel: { models: [row('openrouter', 'model-x')] } },
  }) },
]

assert.deepEqual(providersFromEntries(entries), ['deepseek-account', 'nine-router-pro', 'openrouter'])
assert.deepEqual(providersFromEntries([{ id: 'unknown', usage: [row('', 'mystery')] }]), [''])
assert.deepEqual(providersFromEntries([{ id: 'loading', usage: undefined }]), [])
assert.equal(entriesForProvider(entries, ALL_PROVIDERS), entries)

const scoped = entriesForProvider(entries, 'nine-router-pro')
assert.deepEqual(scoped[0].usage.map(item => item.model), ['gpt-6.2-sol', 'deepseek-flash'])
assert.equal(scoped[1].usage, undefined)
assert.deepEqual(scoped[2].usage, [])
assert.deepEqual(scoped[3].usage, [])
assert.equal(entries[0].usage.length, 3)
assert.equal(modelsForProvider(allModels, ALL_PROVIDERS), allModels)

console.log('provider selector passed: dynamic list, all/one/unknown provider, missing projections, immutable filtering')
