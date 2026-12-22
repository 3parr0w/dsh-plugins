import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { apply, internals } from '../index.js'

const GITLAB = 'mcp__gitlab__get_issue'
const GITLAB_WRITE = 'mcp__gitlab__add_comment'
const OTHER = 'mcp__team_alpha__search'
const RESOURCE = 'read_mcp_resource'
const RESOURCE_LIST = 'list_mcp_resources'
const JIRA = 'jira_search_issues'
const JIRA_START = 'jira_start_work'
const FIGMA = 'figma_call'
const CUA = 'cua_run_code'
const WEB = 'web_search'
const WEB_FETCH = 'web_fetch'
const ORDINARY = 'read'
const ALL_NAMES = [
  RESOURCE_LIST, RESOURCE, GITLAB, GITLAB_WRITE, OTHER, ORDINARY,
  JIRA, JIRA_START, FIGMA, CUA, WEB, WEB_FETCH,
]

function makeHarness(options = {}) {
  const servers = options.servers ?? [
    { name: 'gitlab', configured: true, status: { state: 'connected', toolCount: 2 } },
    { name: 'team_alpha', configured: false, status: { state: 'failed', reason: 'gave-up' } },
    { name: 'off_server', configured: true, status: { state: 'disabled' } },
  ]
  const handlers = new Map()
  const routes = new Map()
  const effects = []
  const listeners = new Map()
  const state = {
    restrictions: new Map(),
    hosts: new Map(),
    sections: new Map(),
    guards: [],
    tools: ALL_NAMES.map((name) => ({ name })),
    approvals: [],
  }
  const log = { info() {}, warn() {} }

  const globalCtx = {
    logger: log,
    effect(fn) {
      const result = fn()
      effects.push(result)
      return result
    },
    on(event, listener) {
      if (!listeners.has(event)) listeners.set(event, new Set())
      listeners.get(event).add(listener)
      return () => listeners.get(event).delete(listener)
    },
    emit(event, ...args) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(...args)
    },
  }

  async function invoke(event, ...args) {
    for (const listener of [...(listeners.get(event) ?? [])]) await listener(...args)
  }

  const ownNames = new Set([CUA, ...(options.extraTools ?? []).map((tool) => tool.name)])
  const allTools = () => [...state.tools, ...(options.extraTools ?? [])]
  function rootList(scope) {
    if (scope === undefined) return allTools().filter((tool) => !ownNames.has(tool.name))
    const denied = new Set(state.restrictions.get(scope) ?? [])
    // Tools registered directly in the Agent scope are not masked by restrict().
    return allTools().filter((tool) => ownNames.has(tool.name) || !denied.has(tool.name))
  }

  const tools = {
    register(tool) {
      state.tools.push(tool)
      globalCtx.emit('tools/change')
      return () => {
        const index = state.tools.indexOf(tool)
        if (index >= 0) state.tools.splice(index, 1)
        globalCtx.emit('tools/change')
      }
    },
    guard(guard) {
      state.guards.push(guard)
      return () => state.guards.splice(state.guards.indexOf(guard), 1)
    },
    getAll(scope) {
      const host = scope === undefined ? undefined : state.hosts.get(scope)
      return (host === undefined ? rootList(scope) : host.getAll(scope)).map((tool) => ({ name: tool.name }))
    },
  }

  const systemPrompt = {
    getSectionOrder(name) {
      assert.ok(name === 'MCP_SERVERS' || name === 'TOOL_COMPUTER_USE')
      return name === 'TOOL_COMPUTER_USE' ? 9000 : 5000
    },
  }

  function childCtx(scope) {
    return {
      tools: {
        restrict(filter) {
          assert.equal(typeof scope, 'object')
          assert.ok(Array.isArray(filter.deny) && filter.deny.length > 0)
          state.restrictions.set(scope, [...filter.deny])
          globalCtx.emit('tools/change')
          return () => {
            if (state.restrictions.get(scope) === filter.deny) state.restrictions.delete(scope)
            globalCtx.emit('tools/change')
          }
        },
        setHosts(registry) {
          assert.equal(typeof scope, 'object')
          if (state.hosts.has(scope)) throw new Error('Only one tool host registry may be set in each scope')
          const base = {
            get(name, viewer) {
              return rootList(viewer).find((tool) => tool.name === name)
            },
            getAll(viewer) {
              return rootList(viewer)
            },
          }
          const undo = registry.include(base)
          state.hosts.set(scope, registry)
          registry.getAll(scope)
          globalCtx.emit('tools/change')
          return () => {
            if (state.hosts.get(scope) === registry) state.hosts.delete(scope)
            undo()
            globalCtx.emit('tools/change')
          }
        },
      },
      systemPrompt: {
        section(section) {
          if (!state.sections.has(scope)) state.sections.set(scope, new Map())
          state.sections.get(scope).set(section.name, section)
          return () => state.sections.get(scope)?.delete(section.name)
        },
      },
    }
  }

  const agent = { id: 'session-one', ctx: null }
  agent.ctx = childCtx(agent)
  const agents = new Map([[agent.id, agent]])
  const connection = {
    fetch: {
      register(route) {
        routes.set(`${route.methods[0]} ${route.path}`, route.fetch)
        return () => routes.delete(`${route.methods[0]} ${route.path}`)
      },
    },
  }

  const ctx = {
    ...globalCtx,
    tools,
    systemPrompt,
    agents: { list: () => [...agents.values()], get: (id) => agents.get(id) },
    approval: {
      async request(request) {
        state.approvals.push(request)
        return options.approval ?? 'rejected'
      },
    },
    mcpManager: { list: () => servers.map((entry) => structuredClone(entry)) },
    connection,
  }

  async function route(method, path, body, query = {}) {
    const handler = routes.get(`${method} /api/mcp-access${path}`)
    assert.ok(handler, `missing route ${method} ${path}`)
    const url = new URL(`http://local/api/mcp-access${path}?${new URLSearchParams(query)}`)
    const request = new Request(url, body === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const response = await handler(request)
    return { status: response.status, body: await response.json() }
  }

  return { ctx, agent, state, invoke, route, globalCtx, tools }
}

test('pure helpers: persisted state is validated and serialized deterministically', () => {
  const allowed = internals.parseStoredState({
    version: 1,
    sessions: {
      b: { servers: ['z', 'a', 'a'] },
      a: { servers: ['gitlab', 3, ''] },
      empty: { servers: [] },
      bad: null,
    },
  })
  assert.deepEqual([...allowed.get('a')], ['gitlab'])
  assert.deepEqual([...allowed.get('b')], ['z', 'a'])
  assert.equal(allowed.has('empty'), false)
  assert.deepEqual(internals.parseStoredState({ version: 2, sessions: { a: { servers: ['x'] } } }).size, 0)
  assert.deepEqual(internals.serializeState(allowed), {
    version: 1,
    sessions: { a: { servers: ['gitlab'] }, b: { servers: ['a', 'z'] } },
  })
})

test('pure helpers: owner parsing and default deny cover MCP tools and resources', () => {
  const names = ['gitlab', 'git', 'team_alpha']
  assert.equal(internals.serverForToolName(GITLAB, names), 'gitlab')
  assert.equal(internals.serverForToolName('mcp__git__read', names), 'git')
  assert.equal(internals.serverForToolName(OTHER, names), 'team_alpha')
  assert.equal(internals.serverForToolName('mcp__unknown__read', names), undefined)
  assert.equal(internals.serverForToolName(ORDINARY, names), undefined)
  assert.equal(internals.inferServerNameFromTool('mcp__playwright__browser_navigate'), 'playwright')
  assert.equal(internals.inferServerNameFromTool(GITLAB), 'gitlab')
  assert.equal(internals.inferServerNameFromTool(ORDINARY), undefined)
  assert.deepEqual(internals.inferredServerNames(
    ['mcp__playwright__browser_navigate', GITLAB, RESOURCE],
    ['gitlab'],
  ), ['playwright'])
  assert.deepEqual(internals.deniedNamesFor(ALL_NAMES, new Set(), names), [
    GITLAB, GITLAB_WRITE, OTHER, RESOURCE, RESOURCE_LIST,
  ].sort())
  assert.deepEqual(internals.deniedNamesFor(ALL_NAMES, new Set(['gitlab']), names), [OTHER])
  assert.deepEqual(internals.normalizeRequestedServers([' gitlab ', 'gitlab', '', 4]), ['gitlab'])
  assert.deepEqual(internals.normalizeRequestedServers('team_alpha'), ['team_alpha'])
  assert.equal(internals.groupOfTool(JIRA).id, 'jira')
  assert.equal(internals.groupOfTool(FIGMA).id, 'figma')
  assert.equal(internals.groupOfTool(CUA).id, 'cua')
  assert.equal(internals.groupOfTool(WEB).id, 'web')
  assert.equal(internals.groupOfTool(WEB_FETCH).id, 'web')
  assert.equal(internals.groupOfTool('read'), undefined)
  assert.equal(internals.isGatedToolName(CUA), true)
  assert.equal(internals.isGatedToolName('read'), false)
  assert.deepEqual(internals.deniedGroupNamesFor(ALL_NAMES, new Set()), [JIRA, JIRA_START, FIGMA, CUA, WEB, WEB_FETCH].sort())
  assert.deepEqual(internals.deniedGroupNamesFor(ALL_NAMES, new Set(['group:jira', 'group:web'])), [FIGMA, CUA].sort())
})

test('activation hides MCP tools by default without hiding ordinary tools', async () => {
  const harness = makeHarness()
  harness.ctx.emit('agent/created', { agent: harness.agent })
  apply(harness.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'mcp-gate-test-')), 'state.json'), log: false })
  const visible = harness.tools.getAll(harness.agent).map((tool) => tool.name)
  assert.ok(visible.includes(ORDINARY))
  assert.ok(visible.includes('tool_access'))
  for (const name of [GITLAB, GITLAB_WRITE, OTHER, RESOURCE, RESOURCE_LIST, JIRA, FIGMA, CUA, WEB, WEB_FETCH]) assert.ok(!visible.includes(name), name)
  assert.ok(harness.state.restrictions.get(harness.agent).includes(GITLAB))
  assert.ok(harness.state.sections.get(harness.agent).has('mcp:gitlab'))
  assert.ok(harness.state.sections.get(harness.agent).has('mcp-resource-servers'))
  assert.ok(harness.state.hosts.has(harness.agent))
  assert.ok(harness.state.sections.get(harness.agent).has('computer-use:dsh-cua'))
})

test('the per-session switch toggles only its session, persists, and guards execution', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'mcp-gate-test-'))
  const stateFile = join(directory, 'state.json')
  const harness = makeHarness()
  apply(harness.ctx, { stateFile, log: false })

  const initial = await harness.route('GET', '/state', undefined, { sessionId: harness.agent.id })
  assert.equal(initial.status, 200)
  assert.equal(initial.body.defaultEnabled, false)
  assert.deepEqual(initial.body.servers.map((server) => [server.name, server.available, server.enabled]), [
    ['gitlab', true, false],
    ['team_alpha', true, false],
    ['off_server', false, false],
  ])
  assert.deepEqual(initial.body.groups.map((group) => [group.id, group.tools, group.enabled]), [
    ['jira', 2, false],
    ['figma', 1, false],
    ['cua', 1, false],
    ['web', 2, false],
  ])

  const on = await harness.route('POST', '/toggle', { sessionId: harness.agent.id, kind: 'server', id: 'gitlab', enabled: true })
  assert.equal(on.status, 200)
  assert.deepEqual(on.body.servers.filter((server) => server.enabled).map((server) => server.name), ['gitlab'])
  const visible = harness.tools.getAll(harness.agent).map((tool) => tool.name)
  for (const name of [GITLAB, GITLAB_WRITE, RESOURCE, RESOURCE_LIST, ORDINARY, 'tool_access']) assert.ok(visible.includes(name), name)
  assert.ok(!visible.includes(OTHER))
  assert.ok(!visible.includes(JIRA))
  assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).sessions[harness.agent.id].servers[0], 'gitlab')
  assert.equal(harness.state.sections.get(harness.agent).has('mcp:gitlab'), false)
  assert.ok(harness.state.sections.get(harness.agent).has('mcp:team_alpha'))

  const guard = harness.state.guards[0]
  const execFor = (name, args = {}) => ({ name, agent: harness.agent, arguments: args })
  assert.equal(guard(execFor(GITLAB)), undefined)
  assert.ok(guard(execFor(RESOURCE, { server: 'gitlab' })) === undefined)
  assert.equal(guard(execFor(RESOURCE, { server: 'team_alpha' })).info.code, 'TOOL_ACCESS_DENIED')
  assert.equal(guard(execFor(OTHER)).info.code, 'TOOL_ACCESS_DENIED')

  const off = await harness.route('POST', '/toggle', { sessionId: harness.agent.id, kind: 'server', id: 'gitlab', enabled: false })
  assert.equal(off.status, 200)
  assert.ok(!harness.tools.getAll(harness.agent).some((tool) => tool.name === GITLAB))
  assert.equal(guard(execFor(GITLAB)).info.code, 'TOOL_ACCESS_DENIED')
  assert.equal(guard(execFor(RESOURCE, { server: 'gitlab' })).info.code, 'TOOL_ACCESS_DENIED')

  const mutated = harness.tools.register({ name: 'mcp__gitlab__late_tool' })
  assert.ok(!harness.tools.getAll(harness.agent).some((tool) => tool.name === 'mcp__gitlab__late_tool'))
  mutated()
})

test('tool_access asks for approval, enables only after allow, and remembers denial', async () => {
  const harness = makeHarness({ approval: 'rejected' })
  apply(harness.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'mcp-gate-test-')), 'state.json'), log: false })
  const gateway = harness.state.tools.find((tool) => tool.name === 'tool_access')
  assert.ok(gateway)
  const exec = { agent: harness.agent, signal: new AbortController().signal }

  const listing = await gateway.execute({ action: 'list' }, exec)
  assert.equal(listing.status, 'ok')
  assert.ok(listing.message.includes('gitlab'))
  assert.equal(listing.servers.find((server) => server.name === 'gitlab').enabled, false)

  const rejected = await gateway.execute({ action: 'request', servers: ['gitlab'], reason: 'read an MR' }, exec)
  assert.equal(rejected.status, 'rejected')
  assert.equal(harness.state.approvals.length, 1)
  assert.ok(harness.state.approvals[0].displayReason.fa.includes('gitlab'))
  assert.ok(!harness.tools.getAll(harness.agent).some((tool) => tool.name === GITLAB))

  harness.ctx.approval.request = async (request) => {
    harness.state.approvals.push(request)
    return 'allowed-once'
  }
  const allowed = await gateway.execute({ action: 'request', servers: ['gitlab'], reason: 'read an MR' }, exec)
  assert.equal(allowed.status, 'allowed')
  assert.ok(harness.tools.getAll(harness.agent).some((tool) => tool.name === GITLAB))
  assert.ok(!harness.tools.getAll(harness.agent).some((tool) => tool.name === OTHER))

  const already = await gateway.execute({ action: 'request', servers: ['gitlab'] }, exec)
  assert.equal(already.status, 'allowed')
  assert.equal(harness.state.approvals.length, 2)

  await assert.rejects(() => gateway.execute({ action: 'request', servers: ['off_server'] }, exec), /Unknown or disabled/)
})

test('a server mounted inside a preset is listed, hidden by default, and switchable', async () => {
  const playwright = 'mcp__playwright__browser_navigate'
  const harness = makeHarness({ extraTools: [{ name: playwright }] })
  apply(harness.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'mcp-gate-test-')), 'state.json'), log: false })

  assert.ok(!harness.tools.getAll(harness.agent).some((tool) => tool.name === playwright))
  const initial = await harness.route('GET', '/state', undefined, { sessionId: harness.agent.id })
  const row = initial.body.servers.find((server) => server.name === 'playwright')
  assert.deepEqual(row, {
    name: 'playwright',
    enabled: false,
    available: true,
    state: 'connected',
    toolCount: 1,
  })
  assert.ok(harness.state.sections.get(harness.agent).has('mcp:playwright'))

  const on = await harness.route('POST', '/toggle', {
    sessionId: harness.agent.id,
    kind: 'server',
    id: 'playwright',
    enabled: true,
  })
  assert.equal(on.status, 200)
  assert.equal(on.body.servers.find((server) => server.name === 'playwright').enabled, true)
  assert.ok(harness.tools.getAll(harness.agent).some((tool) => tool.name === playwright))
  assert.equal(harness.state.sections.get(harness.agent).has('mcp:playwright'), false)
  assert.equal(harness.state.guards[0]({ name: playwright, agent: harness.agent, arguments: {} }), undefined)

  const gateway = harness.state.tools.find((tool) => tool.name === 'tool_access')
  const listing = await gateway.execute({ action: 'list' }, { agent: harness.agent, signal: new AbortController().signal })
  assert.ok(listing.servers.some((server) => server.name === 'playwright' && server.enabled === true))

  const off = await harness.route('POST', '/toggle', {
    sessionId: harness.agent.id,
    kind: 'server',
    id: 'playwright',
    enabled: false,
  })
  assert.equal(off.status, 200)
  assert.ok(!harness.tools.getAll(harness.agent).some((tool) => tool.name === playwright))
  assert.equal(harness.state.guards[0]({ name: playwright, agent: harness.agent, arguments: {} }).info.code, 'TOOL_ACCESS_DENIED')
})

test('optional tool groups are hidden by default, switchable, guarded, and requestable', async () => {
  const harness = makeHarness({ approval: 'allowed-once' })
  apply(harness.ctx, { stateFile: join(mkdtempSync(join(tmpdir(), 'mcp-gate-test-')), 'state.json'), log: false })
  const visible = () => harness.tools.getAll(harness.agent).map((tool) => tool.name)
  for (const name of [JIRA, JIRA_START, FIGMA, CUA, WEB, WEB_FETCH]) assert.ok(!visible().includes(name), name)
  assert.ok(visible().includes(ORDINARY))
  assert.ok(visible().includes('tool_access'))

  const guard = harness.state.guards[0]
  const execFor = (name, args = {}) => ({ name, agent: harness.agent, arguments: args })
  assert.equal(guard(execFor(JIRA)).info.code, 'TOOL_ACCESS_DENIED')
  assert.equal(guard(execFor(CUA)).info.code, 'TOOL_ACCESS_DENIED')
  assert.ok(harness.state.sections.get(harness.agent).has('computer-use:dsh-cua'))

  const on = await harness.route('POST', '/toggle', {
    sessionId: harness.agent.id, kind: 'group', id: 'jira', enabled: true,
  })
  assert.equal(on.status, 200)
  assert.deepEqual(on.body.groups.filter((group) => group.enabled).map((group) => group.id), ['jira'])
  assert.ok(visible().includes(JIRA))
  assert.ok(visible().includes(JIRA_START))
  assert.ok(!visible().includes(FIGMA))
  assert.equal(guard(execFor(JIRA)), undefined)
  assert.equal(harness.state.restrictions.get(harness.agent).includes(JIRA), false)

  const gateway = harness.state.tools.find((tool) => tool.name === 'tool_access')
  const exec = { agent: harness.agent, signal: new AbortController().signal }
  const listing = await gateway.execute({ action: 'list' }, exec)
  assert.equal(listing.status, 'ok')
  assert.ok(listing.groups.some((group) => group.id === 'jira' && group.enabled === true))
  assert.ok(listing.groups.some((group) => group.id === 'web' && group.enabled === false))

  const approved = await gateway.execute({ action: 'request', groups: ['web'], reason: 'look up documentation' }, exec)
  assert.equal(approved.status, 'allowed')
  assert.ok(approved.groups.some((group) => group.id === 'web' && group.enabled === true))
  assert.ok(visible().includes(WEB))
  assert.ok(visible().includes(WEB_FETCH))
  assert.ok(!visible().includes(CUA))
  assert.equal(guard(execFor(CUA)).info.code, 'TOOL_ACCESS_DENIED')
  assert.match(harness.state.approvals.at(-1).reason, /Web tool group/)
  assert.ok(harness.state.approvals.at(-1).displayReason.fa.includes('Web tool group'))

  const off = await harness.route('POST', '/toggle', {
    sessionId: harness.agent.id, kind: 'group', id: 'web', enabled: false,
  })
  assert.equal(off.status, 200)
  assert.ok(!visible().includes(WEB))
  assert.equal(guard(execFor(WEB)).info.code, 'TOOL_ACCESS_DENIED')

  // Computer use is registered directly in the Agent scope, outside restrict().
  // The visibility host must hide and reveal it without changing the guard.
  const cuaOn = await harness.route('POST', '/toggle', {
    sessionId: harness.agent.id, kind: 'group', id: 'cua', enabled: true,
  })
  assert.equal(cuaOn.status, 200)
  assert.ok(visible().includes(CUA))
  assert.equal(guard(execFor(CUA)), undefined)
  assert.equal(harness.state.sections.get(harness.agent).has('computer-use:dsh-cua'), false)
  const cuaOff = await harness.route('POST', '/toggle', {
    sessionId: harness.agent.id, kind: 'group', id: 'cua', enabled: false,
  })
  assert.equal(cuaOff.status, 200)
  assert.ok(!visible().includes(CUA))
  assert.ok(harness.state.sections.get(harness.agent).has('computer-use:dsh-cua'))
  assert.equal(guard(execFor(CUA)).info.code, 'TOOL_ACCESS_DENIED')
})

test('client bundle, manifests, exports, locales, and icon are complete', () => {
  const root = new URL('..', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const bundle = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  assert.equal(manifest.name, '@local/dsh-mcp-access-gate')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.ok(manifest.exports['./client'])
  assert.ok(bundle.includes(`id: "@local/dsh-mcp-access-gate"`))
  assert.ok(bundle.includes("name: 'conversation.input.right'"))
  assert.ok(bundle.includes("name: 'conversation.input.overlay'"))
  assert.ok(!bundle.includes("name: 'conversation.composer.dock'"))
  assert.ok(bundle.includes('useDocumentPortal'))
  assert.ok(bundle.includes('position: fixed;'))
  assert.ok(bundle.includes('positionAnchor'))
  assert.ok(!/from ['"]@deepseek-ai|require\(['"]@deepseek-ai|import\(/.test(bundle))
  for (const localeName of ['en', 'fa']) {
    const locale = JSON.parse(readFileSync(new URL(`../locale/${localeName}.json`, import.meta.url), 'utf8'))
    assert.ok(locale.meta.title.length > 0)
    assert.ok(locale.meta.description.length > 40)
  }
  const icon = readFileSync(new URL('../icon.svg', import.meta.url), 'utf8')
  assert.ok(icon.startsWith('<svg '))
  assert.ok(icon.includes('viewBox="0 0 36 36"'))
  assert.ok(Buffer.byteLength(icon) < 256 * 1024)
  const clientSource = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
  assert.ok(clientSource.includes("ctx.locale.register(NS, 'fa', en)"))
  assert.ok(!clientSource.includes('@deepseek-ai/'))
  void root
})
