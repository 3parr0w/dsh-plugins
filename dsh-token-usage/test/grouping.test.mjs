import assert from 'node:assert/strict'
import { groupSessionEntries, sessionTreeTotal } from '../src/client.js'
// Matches useSessions' Client SessionSummary, not the Host RPC wire shape.
const entry = (id, parentId, origin, tokens = 1) => ({
  id, summary: { parentId, origin }, usage: tokens === null ? undefined : tokens === 0 ? [] : [
    { inputTokens: tokens, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  ],
})
const nodes = groupSessionEntries([entry('child', 'root', 'subagent', 2), entry('root', undefined, undefined, 0), entry('grandchild', 'child', 'subagent', 3), entry('side', 'root', 'side', 4), entry('orphan', 'missing', 'subagent', 5)])
assert.deepEqual(nodes.map(node => node.entry.id), ['root', 'side', 'orphan'])
assert.equal(nodes[0].children[0].children[0].entry.id, 'grandchild')
assert.equal(sessionTreeTotal(nodes[0]), 5)
assert.equal(nodes.reduce((sum, node) => sum + sessionTreeTotal(node), 0), 14)
assert.equal(sessionTreeTotal(groupSessionEntries([entry('loading', undefined, undefined, null)])[0]), undefined)
assert.equal(groupSessionEntries([entry('a', 'b', 'subagent'), entry('b', 'a', 'subagent')]).length, 2)
assert.equal(groupSessionEntries([entry('self', 'self', 'subagent')]).length, 1)
console.log('session grouping passed: nested, empty parent, orphan, side, totals, loading, cycles')
