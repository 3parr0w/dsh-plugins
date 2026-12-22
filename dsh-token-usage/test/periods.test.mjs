import assert from 'node:assert/strict'
import { selectedDays, periodTotals } from '../src/client.js'

const days = selectedDays(Date.parse('2026-12-20T21:00:00Z'))
assert.deepEqual(days, ['2026-12-21', '2026-12-20', '2026-12-14'])
assert.deepEqual(selectedDays(Date.parse('2026-01-01T10:00:00Z')), ['2026-01-01', '2025-12-31', '2025-12-25'])
const row = provider => ({ provider, model: 'deepseek-chat', inputTokens: 10, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 1 })
const snapshot = { values: { viewBe2bc498TokenUsageByModel: { days: [
  { day: days[0], models: [row('nine-router-pro'), row('deepseek')] },
  { day: days[1], models: [row('deepseek')] },
] } } }
const entries = [{ snapshot }, { snapshot: undefined }, { snapshot }]
assert.deepEqual(periodTotals(entries, days), [64, 32, 0])
assert.deepEqual(periodTotals(entries, days, 'nine-router-pro'), [32, 0, 0])
assert.deepEqual(periodTotals(entries, days, 'deepseek'), [32, 32, 0])
assert.deepEqual(periodTotals(entries, days, 'another-provider'), [0, 0, 0])
console.log('period totals passed: all/one/missing providers, Tehran days, month/year boundaries, missing snapshots')
