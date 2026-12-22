/**
 * Optional tool access gate.
 *
 * MCP clients and optional plugin tools normally register globally, so every
 * model request carries all of their JSON schemas. This plugin keeps MCP
 * servers and the optional Jira, Figma, computer-use, and Web tool groups out
 * of an Agent's view until the user enables them for that Session.
 *
 * The gate uses the tool registry's own scoped restriction, so hidden tools
 * stay aligned between tool-schema presentation, lookup, and execution. The
 * small `tool_access` tool lets an Agent ask the user for a server or group
 * when a task needs one. Approval goes through DSH's approval service and
 * therefore shows the standard approval card and fails closed when no answerer
 * is available.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'mcp-access-gate'

/** Services the Host half needs; all are mounted by the Desktop profile. */
export const inject = ['tools', 'agents', 'approval', 'mcpManager', 'connection', 'systemPrompt']

const RESOURCE_TOOLS = new Set([
  'list_mcp_resources',
  'list_mcp_resource_templates',
  'read_mcp_resource',
])

/**
 * Optional plugin tool groups managed alongside MCP servers. Core work tools
 * (file reads/edits, shell, todo, subagents, jobs, scheduling) stay untouched.
 * A group is identified by the stable token `group:<id>` in the Session's
 * allowed set, so it can never collide with an MCP server name.
 */
const TOOL_GROUPS = [
  {
    id: 'jira',
    label: 'Jira',
    matches: (toolName) => toolName.startsWith('jira_'),
  },
  {
    id: 'figma',
    label: 'Figma',
    matches: (toolName) => toolName.startsWith('figma_'),
  },
  {
    id: 'cua',
    label: 'Computer use',
    matches: (toolName) => toolName.startsWith('cua_') || toolName === 'computer_use',
  },
  {
    id: 'web',
    label: 'Web',
    matches: (toolName) => toolName.startsWith('web_'),
  },
]

const STATE_VERSION = 1
const MCP_PREFIX = 'mcp__'
const RESOURCE_SECTION = 'mcp-resource-servers'
const CUA_SECTION = 'computer-use:dsh-cua'
const GROUP_TOKEN_PREFIX = 'group:'
// Persisted allowed tokens use plain MCP server names and `group:<id>` for optional groups.

/** Return a short message for a caught value. */
function errorMessage(error) {
  return error && typeof error === 'object' && typeof error.message === 'string'
    ? error.message
    : String(error)
}

/** Trim a value to a bounded single-paragraph string. */
function boundedText(value, max) {
  if (typeof value !== 'string') return ''
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Validate the persisted document and return Session id -> allowed server set. */
function parseStoredState(value) {
  const allowed = new Map()
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return allowed
  if (value.version !== STATE_VERSION) return allowed
  if (value.sessions === null || typeof value.sessions !== 'object' || Array.isArray(value.sessions)) return allowed
  for (const [sessionId, record] of Object.entries(value.sessions)) {
    if (typeof sessionId !== 'string' || sessionId === '') continue
    if (record === null || typeof record !== 'object') continue
    const servers = Array.isArray(record.servers) ? record.servers : []
    const names = servers
      .filter((server) => typeof server === 'string')
      .map((server) => server.trim())
      .filter((server) => server !== '')
    if (names.length > 0) allowed.set(sessionId, new Set(names))
  }
  return allowed
}

/** Produce the stable persisted JSON shape. Empty sessions are omitted. */
function serializeState(allowed) {
  const sessions = {}
  for (const [sessionId, servers] of [...allowed].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (servers.size === 0) continue
    sessions[sessionId] = { servers: [...servers].sort() }
  }
  return { version: STATE_VERSION, sessions }
}

/** Whether a tool name belongs to the MCP surface this gate manages. */
function isMcpRelatedToolName(name) {
  return typeof name === 'string' && (name.startsWith(MCP_PREFIX) || RESOURCE_TOOLS.has(name))
}

function groupOfTool(name) {
  return typeof name === 'string' ? TOOL_GROUPS.find((group) => group.matches(name)) : undefined
}

function isGatedToolName(name) {
  return isMcpRelatedToolName(name) || groupOfTool(name) !== undefined
}

function groupToken(id) {
  return `${GROUP_TOKEN_PREFIX}${id}`
}

/**
 * Find the server that owns a public MCP tool name. Longest-first matching
 * keeps server names that contain underscores or are prefixes of each other
 * unambiguous.
 */
function serverForToolName(name, serverNames) {
  if (typeof name !== 'string' || !name.startsWith(MCP_PREFIX)) return undefined
  const sorted = [...new Set(serverNames)].sort((a, b) => b.length - a.length)
  return sorted.find((server) => name.startsWith(`${MCP_PREFIX}${server}__`))
}

/**
 * Recover the namespace of a server-scoped MCP client that is outside the
 * global manager, such as a client mounted inside an agent preset. A managed
 * server name is matched by `serverForToolName` first; this fallback is for
 * tools that remain after that match.
 */
function inferServerNameFromTool(name) {
  if (typeof name !== 'string' || !name.startsWith(MCP_PREFIX)) return undefined
  const rest = name.slice(MCP_PREFIX.length)
  const separator = rest.indexOf('__')
  if (separator <= 0) return undefined
  return rest.slice(0, separator)
}

/** Server names not supplied by the global manager, inferred from one Agent's visible MCP tools. */
function inferredServerNames(toolNames, managerNames) {
  const managed = new Set(managerNames)
  const inferred = new Set()
  for (const toolName of toolNames) {
    if (!toolName.startsWith(MCP_PREFIX) || serverForToolName(toolName, managed) !== undefined) continue
    const serverName = inferServerNameFromTool(toolName)
    if (serverName !== undefined && !managed.has(serverName)) inferred.add(serverName)
  }
  return [...inferred]
}

/**
 * Compute the exact deny list for one Agent. Unknown `mcp__*` names fail
 * closed. The shared MCP resource tools are available only once at least one
 * server is enabled; a synchronous execution guard still checks their server
 * argument.
 */
function deniedNamesFor(toolNames, allowedServers, serverNames) {
  const denied = new Set()
  for (const toolName of toolNames) {
    if (RESOURCE_TOOLS.has(toolName)) {
      if (allowedServers.size === 0) denied.add(toolName)
      continue
    }
    if (!toolName.startsWith(MCP_PREFIX)) continue
    const server = serverForToolName(toolName, serverNames)
    if (server === undefined || !allowedServers.has(server)) denied.add(toolName)
  }
  return [...denied].sort()
}

/** Return the non-MCP group tools whose group is not enabled for this Session. */
function deniedGroupNamesFor(toolNames, allowedTokens) {
  const denied = new Set()
  for (const toolName of toolNames) {
    const group = groupOfTool(toolName)
    if (group !== undefined && !allowedTokens.has(groupToken(group.id))) denied.add(toolName)
  }
  return [...denied].sort()
}

/** Normalize the requested server list from model arguments. */
function normalizeRequestedServers(value) {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  return [...new Set(raw
    .filter((item) => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item !== ''))]
}

function sameStrings(a, b) {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

/** Pure helpers exported for `node --test`. */
export const internals = {
  RESOURCE_TOOLS,
  TOOL_GROUPS,
  parseStoredState,
  serializeState,
  isMcpRelatedToolName,
  groupOfTool,
  isGatedToolName,
  groupToken,
  serverForToolName,
  inferServerNameFromTool,
  inferredServerNames,
  deniedNamesFor,
  deniedGroupNamesFor,
  normalizeRequestedServers,
}

/** Resolve the optional state-file setting, defaulting beside the profile's other data. */
function normalizeConfig(raw) {
  const config = raw && typeof raw === 'object' ? raw : {}
  const home = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME.trim()
    : join(homedir(), '.dsh')
  const stateFile = typeof config.stateFile === 'string' && config.stateFile.trim() !== ''
    ? config.stateFile.trim()
    : join(home, 'mcp-access-gate', 'state.json')
  return { stateFile, log: config.log !== false }
}

function outputServers(view) {
  return view.map((server) => ({
    name: server.name,
    enabled: server.enabled,
    state: server.state,
    toolCount: server.toolCount,
  }))
}

function outputGroups(view) {
  return view.map((group) => ({
    id: group.id,
    enabled: group.enabled,
    tools: group.tools,
  }))
}

export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const info = (...parts) => {
    if (config.log) ctx.logger?.info?.('[mcp-access-gate]', ...parts)
  }
  const warn = (...parts) => ctx.logger?.warn?.('[mcp-access-gate]', ...parts)

  let disposed = false
  let updating = 0
  let allowed = loadAllowed()
  const records = new Map()

  function loadAllowed() {
    try {
      if (!existsSync(config.stateFile)) return new Map()
      return parseStoredState(JSON.parse(readFileSync(config.stateFile, 'utf8')))
    } catch (error) {
      warn(`could not read ${config.stateFile}: ${errorMessage(error)}`)
      return new Map()
    }
  }

  function saveAllowed() {
    const text = `${JSON.stringify(serializeState(allowed), null, 2)}\n`
    const directory = dirname(config.stateFile)
    mkdirSync(directory, { recursive: true })
    const temporary = `${config.stateFile}.${process.pid}.tmp`
    writeFileSync(temporary, text, 'utf8')
    try {
      renameSync(temporary, config.stateFile)
    } catch (error) {
      // Some Windows hosts refuse replacing an open destination with rename.
      try {
        writeFileSync(config.stateFile, text, 'utf8')
        try { unlinkSync(temporary) } catch { /* best effort */ }
      } catch (fallbackError) {
        try { unlinkSync(temporary) } catch { /* best effort */ }
        throw fallbackError
      }
      warn(`atomic state replace failed, wrote directly: ${errorMessage(error)}`)
    }
  }

  function allowedFor(sessionId) {
    return new Set(allowed.get(sessionId) ?? [])
  }

  /** Persist first, then publish the new in-memory set; a failed write changes nothing. */
  function changeAllowed(sessionId, mutate) {
    const previous = allowed.get(sessionId)
    const next = new Set(previous ?? [])
    mutate(next)
    if (next.size === 0) allowed.delete(sessionId)
    else allowed.set(sessionId, next)
    try {
      saveAllowed()
    } catch (error) {
      if (previous === undefined) allowed.delete(sessionId)
      else allowed.set(sessionId, previous)
      throw error
    }
  }

  function managerServers() {
    try {
      return ctx.mcpManager.list()
    } catch (error) {
      warn(`mcpManager.list failed: ${errorMessage(error)}`)
      return []
    }
  }

  function serverViews(sessionId) {
    const enabled = allowedFor(sessionId)
    const managed = managerServers()
    const views = managed.map((entry) => {
      const status = entry.status && typeof entry.status === 'object' ? entry.status : {}
      const state = typeof status.state === 'string' ? status.state : 'unknown'
      const available = state !== 'disabled' && state !== 'closed'
      return {
        name: entry.name,
        enabled: available && enabled.has(entry.name),
        available,
        state,
        toolCount: state === 'connected' && Number.isFinite(status.toolCount)
          ? Math.max(0, Math.trunc(status.toolCount))
          : 0,
      }
    })
    // A preset may mount its own mcp-client (for example Playwright in QA).
    // Such a server is not in the global manager, but its tools still pass
    // through this Session and must be visible in this control.
    const agent = ctx.agents.get(sessionId)
    const record = agent === undefined ? undefined : records.get(agent)
    if (record !== undefined) {
      const knownNames = new Set(views.map((view) => view.name))
      for (const serverName of inferredServerNames(record.knownTools, [...knownNames])) {
        const toolCount = [...record.knownTools]
          .filter((toolName) => toolName.startsWith(`${MCP_PREFIX}${serverName}__`))
          .length
        views.push({
          name: serverName,
          enabled: enabled.has(serverName),
          available: true,
          state: 'connected',
          toolCount,
        })
      }
    }
    return views
  }

  /** Optional non-MCP tool groups present in one live Agent's scoped tool set. */
  function groupViews(sessionId) {
    const agent = ctx.agents.get(sessionId)
    const record = agent === undefined ? undefined : records.get(agent)
    if (record === undefined) return []
    const enabled = allowedFor(sessionId)
    return TOOL_GROUPS
      .map((group) => ({
        id: group.id,
        tools: [...record.knownTools].filter((toolName) => group.matches(toolName)).length,
        enabled: enabled.has(groupToken(group.id)),
        available: true,
      }))
      .filter((group) => group.tools > 0)
  }

  function statePayload(sessionId) {
    return {
      sessionId,
      defaultEnabled: false,
      servers: serverViews(sessionId),
      groups: groupViews(sessionId),
    }
  }

  function recordFor(agent) {
    let record = records.get(agent)
    if (record === undefined) {
      record = {
        agent,
        knownTools: new Set(),
        denied: [],
        restriction: undefined,
        shadows: new Map(),
        hostDispose: undefined,
        hostFailed: false,
        rootView: undefined,
      }
      records.set(agent, record)
    }
    return record
  }

  /**
   * A visibility host for tools registered directly in this Agent's own scope
   * (for example dsh-cua's per-Agent `cua_run_code`). `tools.restrict()` only
   * masks inherited tools, so a host registry is also needed to keep those
   * own-scope schemas out of the model step. It reads the root through the
   * view supplied by `tools.setHosts` and never calls `ctx.tools`.
   */
  function createVisibilityHost(agent, record) {
    let base
    const allowed = (toolName) => {
      if (!isGatedToolName(toolName)) return true
      if (RESOURCE_TOOLS.has(toolName)) return base !== undefined
      const tokens = allowedFor(String(agent.id))
      if (toolName.startsWith(MCP_PREFIX)) {
        const managedNames = managerServers().map((entry) => entry.name)
        const serverNames = [...new Set([
          ...managedNames,
          ...inferredServerNames(record.knownTools, managedNames),
        ])]
        const serverName = serverForToolName(toolName, serverNames)
        return serverName !== undefined && tokens.has(serverName)
      }
      const group = groupOfTool(toolName)
      return group !== undefined && tokens.has(groupToken(group.id))
    }
    const host = {
      register() {
        throw new Error('tool-access visibility host is read-only')
      },
      include(view) {
        base = view
        record.rootView = view
        return () => {
          if (base === view) base = undefined
          if (record.rootView === view) record.rootView = undefined
        }
      },
      get(name, scope) {
        return allowed(name) ? base?.get(name, scope) : undefined
      },
      getAll(scope) {
        const definitions = base?.getAll(scope) ?? []
        return definitions.filter((definition) => allowed(definition.name))
      },
    }
    return host
  }

  /** Add newly seen gated names (MCP tools and optional plugin groups), including preset-scoped tools. */
  function observeTools(agent, record) {
    let changed = false
    const add = (definitions) => {
      for (const definition of definitions) {
        const toolName = definition && typeof definition.name === 'string' ? definition.name : undefined
        if (toolName !== undefined && isGatedToolName(toolName) && !record.knownTools.has(toolName)) {
          record.knownTools.add(toolName)
          changed = true
        }
      }
    }
    try {
      // The root view bypasses this plugin's own visibility host; otherwise
      // denied own-scope tools would disappear from the registry inventory.
      add(record.rootView === undefined ? ctx.tools.getAll(agent) : record.rootView.getAll(agent))
    } catch (error) { warn(`could not read tools of ${agent.id}: ${errorMessage(error)}`) }
    try { add(ctx.tools.getAll()) } catch (error) { warn(`could not read global tools: ${errorMessage(error)}`) }
    return changed
  }

  function reconcileShadows(record, serverNames, enabled) {
    const desired = new Set([RESOURCE_SECTION])
    for (const serverName of serverNames) {
      if (!enabled.has(serverName)) desired.add(`mcp:${serverName}`)
    }
    const allowedTokens = allowedFor(String(record.agent.id))
    const hasCuaTools = [...record.knownTools].some((toolName) => groupOfTool(toolName)?.id === 'cua')
    if (hasCuaTools && !allowedTokens.has(groupToken('cua'))) desired.add(CUA_SECTION)
    for (const [sectionName, dispose] of [...record.shadows]) {
      if (desired.has(sectionName)) continue
      record.shadows.delete(sectionName)
      try { dispose() } catch (error) { warn(`could not reveal section ${sectionName}: ${errorMessage(error)}`) }
    }
    for (const sectionName of desired) {
      if (record.shadows.has(sectionName)) continue
      try {
        const order = ctx.systemPrompt.getSectionOrder(
          sectionName === CUA_SECTION ? 'TOOL_COMPUTER_USE' : 'MCP_SERVERS',
        )
        const dispose = record.agent.ctx.systemPrompt.section({
          name: sectionName,
          order,
          interpolate: false,
          text: '',
        })
        record.shadows.set(sectionName, dispose)
      } catch (error) {
        warn(`could not mask section ${sectionName}: ${errorMessage(error)}`)
      }
    }
  }

  function reconcile(agent, reason = 'refresh') {
    if (disposed) return
    const record = recordFor(agent)
    observeTools(agent, record)
    if (record.hostDispose === undefined && !record.hostFailed) {
      updating += 1
      try {
        record.hostDispose = agent.ctx.tools.setHosts(createVisibilityHost(agent, record))
      } catch (error) {
        record.hostFailed = true
        warn(`could not install own-scope visibility host for ${agent.id}: ${errorMessage(error)}`)
      } finally {
        updating -= 1
      }
    }
    const servers = managerServers()
    const managedNames = servers.map((entry) => entry.name)
    const inferred = inferredServerNames(record.knownTools, managedNames)
    const serverNames = [...managedNames, ...inferred]
    const allowedTokens = allowedFor(String(agent.id))
    const enabledServers = new Set([...allowedTokens].filter((token) => !token.startsWith(GROUP_TOKEN_PREFIX)))
    const available = new Set(servers
      .filter((entry) => entry.status?.state !== 'disabled' && entry.status?.state !== 'closed')
      .map((entry) => entry.name))
    for (const serverName of inferred) available.add(serverName)
    const enabledAvailable = new Set([...enabledServers].filter((serverName) => available.has(serverName)))
    const deniedMcp = deniedNamesFor(record.knownTools, enabledAvailable, serverNames)
    const deniedGroups = deniedGroupNamesFor(record.knownTools, allowedTokens)
    const denied = [...new Set([...deniedMcp, ...deniedGroups])].sort()

    if (!sameStrings(record.denied, denied)) {
      updating += 1
      try {
        try { record.restriction?.() } catch (error) { warn(`could not lift restriction: ${errorMessage(error)}`) }
        record.restriction = undefined
        record.denied = denied
        if (denied.length > 0) {
          record.restriction = agent.ctx.tools.restrict({ deny: denied })
        }
      } catch (error) {
        record.denied = []
        warn(`could not apply MCP restriction for ${agent.id}: ${errorMessage(error)}`)
      } finally {
        updating -= 1
      }
    }
    reconcileShadows(record, serverNames, enabledServers)
    if (reason !== 'tools/change') {
      info(`session ${agent.id}: ${allowedTokens.size} enabled target(s), ${denied.length} hidden optional tool(s) (${reason})`)
    }
  }

  function refreshAll(reason) {
    if (disposed || updating > 0) return
    updating += 1
    try {
      for (const agent of ctx.agents.list()) reconcile(agent, reason)
    } finally {
      updating -= 1
    }
  }

  function setTargetEnabled(sessionId, kind, id, enabled) {
    const agent = ctx.agents.get(sessionId)
    if (agent === undefined) {
      const error = new Error('session-not-live')
      error.code = 'session-not-live'
      throw error
    }
    if (kind === 'group') {
      const group = groupViews(sessionId).find((entry) => entry.id === id)
      if (group === undefined) {
        const error = new Error('unknown-group')
        error.code = 'unknown-group'
        throw error
      }
      const token = groupToken(id)
      changeAllowed(sessionId, (next) => {
        if (enabled) next.add(token)
        else next.delete(token)
      })
    } else {
      const server = serverViews(sessionId).find((entry) => entry.name === id)
      if (server === undefined) {
        const error = new Error('unknown-server')
        error.code = 'unknown-server'
        throw error
      }
      if (enabled && !server.available) {
        const error = new Error('server-unavailable')
        error.code = 'server-unavailable'
        throw error
      }
      changeAllowed(sessionId, (next) => {
        if (enabled) next.add(id)
        else next.delete(id)
      })
    }
    reconcile(agent, enabled ? 'user-enabled' : 'user-disabled')
    return statePayload(sessionId)
  }

  function addApprovedTargets(sessionId, servers, groups) {
    const agent = ctx.agents.get(sessionId)
    if (agent === undefined) return false
    changeAllowed(sessionId, (next) => {
      for (const serverName of servers) next.add(serverName)
      for (const groupId of groups) next.add(groupToken(groupId))
    })
    reconcile(agent, 'agent-request-approved')
    return true
  }

  // ---- Approval-gated gateway tool ------------------------------------------------

  function groupMeta(id) {
    return TOOL_GROUPS.find((group) => group.id === id)
  }

  function groupLabel(id) {
    return groupMeta(id)?.label ?? id
  }

  function targetNames(servers, groups) {
    return [
      ...servers,
      ...groups.map((groupId) => `${groupLabel(groupId)} tool group (${groupId})`),
    ]
  }

  function listResult(agent) {
    const servers = serverViews(String(agent.id))
    const groups = groupViews(String(agent.id))
    const serverLines = servers.map((server) => {
      const state = server.state === 'connected' ? `connected, ${server.toolCount} tools` : server.state
      return `- ${server.name}: ${server.enabled ? 'enabled' : 'off'} (${state})`
    })
    const groupLines = groups.map((group) => (
      `- ${groupLabel(group.id)} (${group.id}): ${group.enabled ? 'enabled' : 'off'} (${group.tools} tools)`
    ))
    const sections = []
    if (serverLines.length > 0) sections.push(`MCP servers:\n${serverLines.join('\n')}`)
    if (groupLines.length > 0) sections.push(`Optional tool groups:\n${groupLines.join('\n')}`)
    return {
      status: 'ok',
      servers: outputServers(servers),
      groups: outputGroups(groups),
      message: sections.length === 0
        ? 'No optional tools or MCP servers are active for this session.'
        : `${sections.join('\n\n')}\n\nOnly enabled items have their tool definitions included in requests.`,
    }
  }

  async function requestResult(agent, args, exec) {
    const requestedServers = normalizeRequestedServers(args.servers)
    const requestedGroups = normalizeRequestedServers(args.groups)
    if (requestedServers.length === 0 && requestedGroups.length === 0) {
      throw new Error('tool_access request requires at least one name in "servers" or "groups"')
    }
    const views = serverViews(String(agent.id))
    const groups = groupViews(String(agent.id))
    const byName = new Map(views.filter((server) => server.available).map((server) => [server.name, server]))
    const unavailable = requestedServers.filter((serverName) => !byName.has(serverName))
    if (unavailable.length > 0) {
      throw new Error(
        `Unknown or disabled MCP server(s): ${unavailable.join(', ')}. `
        + `Available servers: ${byName.size === 0 ? '(none)' : [...byName.keys()].join(', ')}`,
      )
    }
    const byGroup = new Map(groups.map((group) => [group.id, group]))
    const unavailableGroups = requestedGroups.filter((groupId) => !byGroup.has(groupId))
    if (unavailableGroups.length > 0) {
      throw new Error(
        `Unknown or unavailable tool group(s): ${unavailableGroups.join(', ')}. `
        + `Available groups: ${groups.length === 0 ? '(none)' : groups.map((group) => group.id).join(', ')}`,
      )
    }
    const current = allowedFor(String(agent.id))
    const alreadyServers = requestedServers.filter((serverName) => current.has(serverName))
    const freshServers = requestedServers.filter((serverName) => !current.has(serverName))
    const alreadyGroups = requestedGroups.filter((groupId) => current.has(groupToken(groupId)))
    const freshGroups = requestedGroups.filter((groupId) => !current.has(groupToken(groupId)))
    if (freshServers.length === 0 && freshGroups.length === 0) {
      return {
        status: 'allowed',
        servers: outputServers(views),
        groups: outputGroups(groups),
        message: `Already enabled for this session: ${targetNames(alreadyServers, alreadyGroups).join(', ')}. Their tools are available in your tool list.`,
      }
    }
    const userReason = boundedText(args.reason, 500)
    const freshNames = targetNames(freshServers, freshGroups).join(', ')
    const counts = freshServers.reduce((sum, serverName) => sum + byName.get(serverName).toolCount, 0)
      + freshGroups.reduce((sum, groupId) => sum + byGroup.get(groupId).tools, 0)
    const reason = `Enable optional tools for this session: ${freshNames}. `
      + (counts > 0 ? `This adds ${counts} tool definition(s) to later model requests in this session. ` : '')
      + (userReason === '' ? '' : `Requested because: ${userReason}. `)
      + 'You can turn them off with the Tools control beside the model selector.'
    const englishReason = `Allow optional tools for this session: ${freshNames}? `
      + (counts > 0 ? `This adds ${counts} tool definition(s) to later model requests. ` : '')
      + (userReason === '' ? '' : `Reason: ${userReason}. `)
      + 'You can turn them off with the Tools control beside the model selector.'
    const displayReason = { en: englishReason, fa: englishReason }
    let outcome
    try {
      outcome = await ctx.approval.request({
        agent,
        toolName: 'tool_access',
        ...(exec.callId === undefined ? {} : { callId: exec.callId }),
        reason,
        displayReason,
        ...(exec.signal === undefined ? {} : { signal: exec.signal }),
      })
    } catch (error) {
      warn(`approval request failed for session ${agent.id}: ${errorMessage(error)}`)
      return {
        status: 'unavailable',
        servers: outputServers(views),
        groups: outputGroups(groups),
        message: 'The permission prompt could not be shown, so no optional tools were enabled. Do not retry automatically.',
      }
    }
    if (outcome === 'allowed-once') {
      try {
        addApprovedTargets(String(agent.id), freshServers, freshGroups)
      } catch (error) {
        warn(`approved tool state could not be saved: ${errorMessage(error)}`)
        // The approval is already durable in the Session. Keep the grant for
        // this process so the user's explicit decision is not discarded.
        const inMemory = new Set(allowed.get(String(agent.id)) ?? [])
        for (const serverName of freshServers) inMemory.add(serverName)
        for (const groupId of freshGroups) inMemory.add(groupToken(groupId))
        allowed.set(String(agent.id), inMemory)
        reconcile(agent, 'agent-request-approved-memory')
      }
      return {
        status: 'allowed',
        servers: outputServers(serverViews(String(agent.id))),
        groups: outputGroups(groupViews(String(agent.id))),
        message: `Approved. Enabled for this session: ${freshNames}. `
          + 'Their tool definitions will be included from the next model request. '
          + 'You can turn them off with the Tools control beside the model selector.',
      }
    }
    const message = outcome === 'cancelled'
      ? `The permission request was cancelled; no optional tools were enabled for: ${freshNames}.`
      : `The user denied optional tool access for: ${freshNames}. No optional tools were enabled. `
        + 'Continue without them, and do not ask again unless the user requests access.'
    return {
      status: outcome === 'cancelled' ? 'cancelled' : outcome === 'unavailable' ? 'unavailable' : 'rejected',
      servers: outputServers(views),
      groups: outputGroups(groups),
      message,
    }
  }

  const gateway = {
    name: 'tool_access',
    description: 'Access optional tools that are hidden by default to save context: MCP servers and plugin tool groups (Jira, Figma, Web, computer use). '
      + 'Call action "list" to see available servers, groups, and whether each is enabled. '
      + 'When the task genuinely needs an optional tool, call action "request" with server name(s) and/or group id(s) plus a short reason; the user is asked to approve enabling them for this session. '
      + 'After approval, their tools appear in your tool list from the next step. Do not request access for tools that are not needed, and do not repeat a request the user denied.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['action'],
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'request'],
          description: 'List available optional items, or request user approval to enable named servers and/or tool groups for this session.',
        },
        servers: {
          type: 'array',
          items: { type: 'string' },
          description: 'For action "request": exact MCP server names from action "list".',
        },
        groups: {
          type: 'array',
          items: { type: 'string' },
          description: 'For action "request": exact tool group ids from action "list", such as jira, figma, web, or cua.',
        },
        reason: {
          type: 'string',
          description: 'For action "request": a short explanation of why the optional tool is needed.',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['status', 'message', 'servers', 'groups'],
        properties: {
          status: { type: 'string' },
          message: { type: 'string' },
          servers: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['name', 'enabled', 'state', 'toolCount'],
              properties: {
                name: { type: 'string' },
                enabled: { type: 'boolean' },
                state: { type: 'string' },
                toolCount: { type: 'integer' },
              },
            },
          },
          groups: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['id', 'enabled', 'tools'],
              properties: {
                id: { type: 'string' },
                enabled: { type: 'boolean' },
                tools: { type: 'integer' },
              },
            },
          },
        },
      },
      render(_args, value) {
        return [{ type: 'text', text: value.message }]
      },
    },
    async execute(args, exec) {
      const agent = exec.agent
      if (agent === undefined) throw new Error('tool_access requires an Agent')
      const action = args && typeof args === 'object' ? args.action : undefined
      if (action === 'list') return listResult(agent)
      if (action === 'request') return await requestResult(agent, args, exec)
      throw new Error('tool_access action must be "list" or "request"')
    },
  }

  // ---- Wiring ---------------------------------------------------------------------

  ctx.effect(() => ctx.tools.register(gateway), 'mcp-access-gate: tool')

  ctx.effect(() => ctx.tools.guard((exec) => {
    if (!isGatedToolName(exec.name)) return undefined
    const agent = exec.agent
    if (agent === undefined) return { reason: 'Optional tools require an Agent context.' }
    const enabled = allowedFor(String(agent.id))
    if (isMcpRelatedToolName(exec.name)) {
      if (RESOURCE_TOOLS.has(exec.name)) {
        const serverName = exec.arguments && typeof exec.arguments === 'object'
          ? String(exec.arguments.server ?? '')
          : ''
        if (serverName === '' || !enabled.has(serverName)) {
          return {
            reason: `MCP server "${serverName || '(missing)'}" is not enabled for this session. Use tool_access to ask the user for access.`,
            info: { name: 'tool_access', code: 'TOOL_ACCESS_DENIED' },
          }
        }
        return undefined
      }
      const managerNames = managerServers().map((entry) => entry.name)
      const record = records.get(agent)
      const serverNames = record === undefined
        ? managerNames
        : [...managerNames, ...inferredServerNames(record.knownTools, managerNames)]
      const serverName = serverForToolName(exec.name, serverNames)
      if (serverName === undefined || !enabled.has(serverName)) {
        return {
          reason: `MCP server "${serverName ?? 'unknown'}" is not enabled for this session. Use tool_access to ask the user for access.`,
          info: { name: 'tool_access', code: 'TOOL_ACCESS_DENIED' },
        }
      }
      return undefined
    }
    const group = groupOfTool(exec.name)
    if (group !== undefined && !enabled.has(groupToken(group.id))) {
      return {
        reason: `${group.label} tools are not enabled for this session. Use tool_access to ask the user for access.`,
        info: { name: 'tool_access', code: 'TOOL_ACCESS_DENIED' },
      }
    }
    return undefined
  }), 'mcp-access-gate: execution guard')

  ctx.effect(() => {
    const stopCreated = ctx.on('agent/created', ({ agent }) => {
      try { reconcile(agent, 'agent-created') } catch (error) { warn(`agent setup failed for ${agent.id}: ${errorMessage(error)}`) }
    })
    const stopDisposed = ctx.on('agent/disposed', ({ agent }) => {
      const record = records.get(agent)
      if (record === undefined) return
      records.delete(agent)
      try { record.restriction?.() } catch { /* the agent scope is already disposing */ }
      try { record.hostDispose?.() } catch { /* the agent scope is already disposing */ }
      for (const dispose of record.shadows.values()) {
        try { dispose() } catch { /* the agent scope is already disposing */ }
      }
    })
    const stopTools = ctx.on('tools/change', () => { refreshAll('tools/change') })
    const stopMcp = ctx.on('mcp-manager/status', () => { refreshAll('mcp-server-status') })
    return () => {
      disposed = true
      stopCreated()
      stopDisposed()
      stopTools()
      stopMcp()
      for (const record of records.values()) {
        try { record.restriction?.() } catch { /* best effort */ }
        try { record.hostDispose?.() } catch { /* best effort */ }
        for (const dispose of record.shadows.values()) {
          try { dispose() } catch { /* best effort */ }
        }
      }
      records.clear()
    }
  }, 'mcp-access-gate: lifecycle')

  // Existing Agents live across plugin reloads; protect them before the next step.
  for (const agent of ctx.agents.list()) {
    try { reconcile(agent, 'plugin-start') } catch (error) { warn(`startup reconcile failed for ${agent.id}: ${errorMessage(error)}`) }
  }

  // ---- Small Host JSON bridge for the composer controls ----------------------------

  const ROUTE = '/api/mcp-access'
  const json = (status, value) => new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
  const failure = (status, error, detail) => json(status, detail === undefined ? { error } : { error, detail })

  const stateHandler = async (request) => {
    const sessionId = new URL(request.url).searchParams.get('sessionId') ?? ''
    if (sessionId === '') return failure(400, 'missing-session')
    if (ctx.agents.get(sessionId) === undefined) return failure(409, 'session-not-live')
    return json(200, statePayload(sessionId))
  }

  const toggleHandler = async (request) => {
    let input
    try { input = await request.json() } catch { return failure(400, 'invalid-json') }
    if (input === null || typeof input !== 'object') return failure(400, 'invalid-body')
    const sessionId = typeof input.sessionId === 'string' ? input.sessionId.trim() : ''
    const kind = input.kind === 'group' || input.kind === 'server'
      ? input.kind
      : typeof input.server === 'string' && input.server.trim() !== '' ? 'server' : ''
    const id = typeof input.id === 'string'
      ? input.id.trim()
      : kind === 'server' && typeof input.server === 'string' ? input.server.trim() : ''
    const enabled = input.enabled
    if (sessionId === '' || kind === '' || id === '' || typeof enabled !== 'boolean') {
      return failure(400, 'invalid-request')
    }
    try {
      return json(200, setTargetEnabled(sessionId, kind, id, enabled))
    } catch (error) {
      const code = error && typeof error.code === 'string' ? error.code : 'state-write-failed'
      const status = code === 'session-not-live' ? 409
        : code === 'unknown-server' || code === 'unknown-group' || code === 'server-unavailable' ? 400
        : 500
      if (status === 500) warn(`toggle failed: ${errorMessage(error)}`)
      return failure(status, code)
    }
  }

  const registerRoute = (path, method, fetch) => {
    ctx.effect(() => ctx.connection.fetch.register({
      path,
      methods: [method],
      requestBody: 'buffered',
      fetch,
    }), `mcp-access-gate: ${method} ${path}`)
  }
  registerRoute(`${ROUTE}/state`, 'GET', stateHandler)
  registerRoute(`${ROUTE}/toggle`, 'POST', toggleHandler)

  info(`ready; state file ${config.stateFile}; ${managerServers().length} MCP server(s) and ${TOOL_GROUPS.length} optional tool group(s)`)
}
