window.__ModuleLoader__.load({
	id: "@local/dsh-mcp-access-gate",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		/**
		 * Optional tool access gate — browser half.
		 *
		 * Adds a compact control beside the model selector. Clicking it opens a
		 * floating popover above the composer (through the application document
		 * portal) with switches for MCP servers and optional plugin tool groups.
		 * Everything starts off for a new session.
		 */

		const React = require('react')
		const h = React.createElement

		const NS = 'mcp-access-gate'
		const ROUTE = '/api/mcp-access'
		const GROUP_LABEL_KEYS = {
		  jira: 'groupJira',
		  figma: 'groupFigma',
		  cua: 'groupCua',
		  web: 'groupWeb',
		}

		const en = {
		  chipOff: 'Tools off',
		  chipOn: 'Tools · {count} on',
		  chipChecking: 'Tools …',
		  chipError: 'Tools unavailable',
		  chipTitleOff: 'Optional tools and MCP tools are hidden. Choose what this session can use.',
		  chipTitleOn: 'Enabled tools and MCP servers are included in requests. Click to manage.',
		  chipTitleChecking: 'Checking optional tools for this session.',
		  chipTitleError: 'Could not read optional tools for this session. Click to retry.',
		  panelTitle: 'Tool access for this session',
		  panelHelp: 'Optional tools and MCP servers are off by default. Enabled items send their tool definitions with requests in this session.',
		  mcpServersSection: 'MCP servers',
		  groupsSection: 'Tool groups',
		  groupJira: 'Jira',
		  groupFigma: 'Figma',
		  groupCua: 'Computer use',
		  groupWeb: 'Web',
		  close: 'Close',
		  noItems: 'No optional tools or MCP servers are active for this session.',
		  checking: 'Checking optional tools…',
		  saving: 'Saving…',
		  toolCount: '{count} tools',
		  toolCountOne: '1 tool',
		  connectedTools: 'Connected · {count} tools',
		  connecting: 'Connecting…',
		  waitingAuth: 'Waiting for authorization',
		  failed: 'Connection failed',
		  disabled: 'Disabled in MCP settings',
		  unknown: 'Unavailable',
		  loadError: 'Could not read optional tools.',
		  saveError: 'Could not update {name}. Try again with the switch.',
		  enableItem: 'Enable {name} for this session',
		  disableItem: 'Disable {name} for this session',
		  deniedNote: 'The agent can ask for an item. If you approve, it stays on for this session until you switch it off here.',
		}

		const STYLE_TEXT = `
		.dsh-mcp-chip {
		  box-sizing: border-box;
		  display: inline-flex;
		  align-items: center;
		  gap: 6px;
		  height: 28px;
		  padding: 0 9px;
		  border: 1px solid var(--dsw-alias-border-l1);
		  border-radius: var(--dsw-radius-sm, 8px);
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-secondary);
		  font: inherit;
		  font-size: 13px;
		  font-weight: 500;
		  line-height: 20px;
		  white-space: nowrap;
		  cursor: pointer;
		}
		.dsh-mcp-chip:hover {
		  background: var(--dsw-alias-bg-base);
		  color: var(--dsw-alias-label-primary);
		}
		.dsh-mcp-chip:focus-visible,
		.dsh-mcp-switch:focus-visible,
		.dsh-mcp-close:focus-visible {
		  outline: 2px solid var(--dsw-alias-brand-primary);
		  outline-offset: 2px;
		}
		.dsh-mcp-chip[aria-expanded="true"] {
		  border-color: var(--dsw-alias-brand-primary);
		  background: var(--dsw-alias-bg-base);
		  color: var(--dsw-alias-label-primary);
		}
		.dsh-mcp-chip-dot {
		  flex: none;
		  width: 7px;
		  height: 7px;
		  border-radius: 50%;
		  background: var(--dsw-alias-state-idle-primary);
		}
		.dsh-mcp-chip[data-on] .dsh-mcp-chip-dot {
		  background: var(--dsw-alias-state-success-primary);
		}
		.dsh-mcp-chip-glyph {
		  flex: none;
		  width: 14px;
		  height: 14px;
		  color: currentColor;
		}
		.dsh-mcp-chip-chevron {
		  flex: none;
		  width: 10px;
		  height: 10px;
		  opacity: .72;
		  transition: transform 120ms ease;
		}
		.dsh-mcp-chip[aria-expanded="true"] .dsh-mcp-chip-chevron {
		  transform: rotate(180deg);
		}
		.dsh-mcp-panel {
		  position: fixed;
		  z-index: 1200;
		  box-sizing: border-box;
		  --panel-width: min(360px, calc(100vw - 24px));
		  width: var(--panel-width);
		  max-height: min(460px, calc(100dvh - 24px));
		  overflow-x: hidden;
		  overflow-y: auto;
		  padding: 12px 14px;
		  border: 1px solid var(--dsw-alias-border-l1);
		  border-radius: var(--dsw-radius-lg, 12px);
		  background: var(--dsw-specific-menu, var(--dsw-alias-bg-overlay));
		  backdrop-filter: var(--dsw-menu-backdrop-filter);
		  box-shadow: var(--dsw-elevation-prominent, 0 8px 24px -12px var(--dsw-alias-label-secondary));
		  color: var(--dsw-alias-label-primary);
		  font-size: 13px;
		  line-height: 20px;
		  bottom: 120px;
		  bottom: calc(anchor(top) + 10px);
		  left: 50%;
		  left: clamp(12px + var(--panel-width) / 2, anchor(center, 50%), 100% - 12px - var(--panel-width) / 2);
		  transform: translateX(-50%);
		  outline: none;
		  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
		  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
		}
		.dsh-mcp-panel-head {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  margin-bottom: 4px;
		}
		.dsh-mcp-panel-title {
		  flex: 1;
		  margin: 0;
		  font-size: 13px;
		  font-weight: 600;
		}
		.dsh-mcp-close {
		  display: grid;
		  place-items: center;
		  flex: none;
		  width: 26px;
		  height: 26px;
		  padding: 0;
		  border: none;
		  border-radius: 6px;
		  background: transparent;
		  color: var(--dsw-alias-label-secondary);
		  font: inherit;
		  font-size: 18px;
		  line-height: 1;
		  cursor: pointer;
		}
		.dsh-mcp-close:hover {
		  background: var(--dsw-alias-bg-layer-2);
		  color: var(--dsw-alias-label-primary);
		}
		.dsh-mcp-help {
		  margin: 0 0 8px;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		}
		.dsh-mcp-section {
		  margin-top: 10px;
		}
		.dsh-mcp-section-title {
		  margin: 0 0 3px;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 11px;
		  font-weight: 600;
		  line-height: 16px;
		  letter-spacing: .03em;
		  text-transform: uppercase;
		}
		.dsh-mcp-list {
		  display: flex;
		  flex-direction: column;
		  gap: 2px;
		}
		.dsh-mcp-row {
		  display: flex;
		  align-items: center;
		  gap: 10px;
		  min-height: 38px;
		  padding: 3px 0;
		  border-top: 1px solid var(--dsw-alias-border-l1);
		}
		.dsh-mcp-row:first-child {
		  border-top: none;
		}
		.dsh-mcp-row[data-busy] {
		  opacity: .6;
		}
		.dsh-mcp-names {
		  display: flex;
		  flex: 1;
		  flex-direction: column;
		  min-width: 0;
		  unicode-bidi: plaintext;
		}
		.dsh-mcp-name {
		  overflow: hidden;
		  font-weight: 600;
		  text-overflow: ellipsis;
		  white-space: nowrap;
		}
		.dsh-mcp-status {
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		}
		.dsh-mcp-status[data-error] {
		  color: var(--dsw-alias-state-error-primary);
		}
		.dsh-mcp-switch {
		  position: relative;
		  flex: none;
		  width: 34px;
		  height: 20px;
		  padding: 0;
		  border: 1px solid var(--dsw-alias-border-l2);
		  border-radius: 999px;
		  background: var(--dsw-alias-bg-layer-2);
		  cursor: pointer;
		  transition: background-color 120ms ease, border-color 120ms ease;
		}
		.dsh-mcp-switch::after {
		  content: '';
		  position: absolute;
		  top: 2px;
		  left: 2px;
		  width: 14px;
		  height: 14px;
		  border-radius: 50%;
		  background: var(--dsw-alias-label-secondary);
		  transition: transform 120ms ease, background-color 120ms ease;
		}
		.dsh-mcp-switch[aria-checked="true"] {
		  border-color: var(--dsw-alias-state-success-primary);
		  background: var(--dsw-alias-state-success-primary);
		}
		.dsh-mcp-switch[aria-checked="true"]::after {
		  transform: translateX(14px);
		  background: var(--dsw-alias-bg-layer-1);
		}
		.dsh-mcp-switch:disabled {
		  opacity: .45;
		  cursor: default;
		}
		.dsh-mcp-error {
		  margin: 0 0 8px;
		  color: var(--dsw-alias-state-error-primary);
		  font-size: 12px;
		}
		.dsh-mcp-empty {
		  margin: 8px 0 0;
		  color: var(--dsw-alias-label-secondary);
		}
		.dsh-mcp-note {
		  margin: 10px 0 0;
		  color: var(--dsw-alias-label-secondary);
		  font-size: 12px;
		  line-height: 18px;
		}
		@media (prefers-reduced-motion: reduce) {
		  .dsh-mcp-chip-chevron, .dsh-mcp-switch, .dsh-mcp-switch::after { transition: none; }
		}
		`

		function urlOf(path, query) {
		  const url = new URL(ROUTE + path, document.baseURI)
		  for (const [key, value] of Object.entries(query || {})) {
		    if (value !== undefined && value !== '') url.searchParams.set(key, value)
		  }
		  return url.toString()
		}

		async function requestJson(url, init) {
		  const transport = window.__DSH_TRANSPORT__
		  const send = transport !== undefined && typeof transport.fetch === 'function' ? transport.fetch : fetch
		  const response = await send(url, init)
		  let payload = {}
		  try { payload = await response.json() } catch { /* keep the status */ }
		  if (!response.ok) {
		    const error = new Error(payload && typeof payload.error === 'string' ? payload.error : `http-${response.status}`)
		    error.status = response.status
		    throw error
		  }
		  return payload
		}

		function normalizePayload(payload) {
		  const servers = Array.isArray(payload && payload.servers)
		    ? payload.servers
		      .filter((entry) => entry && typeof entry.name === 'string')
		      .map((entry) => ({
		        name: entry.name,
		        enabled: entry.enabled === true,
		        available: entry.available !== false,
		        state: typeof entry.state === 'string' ? entry.state : 'unknown',
		        toolCount: Number.isFinite(entry.toolCount) ? entry.toolCount : 0,
		      }))
		    : []
		  const groups = Array.isArray(payload && payload.groups)
		    ? payload.groups
		      .filter((entry) => entry && typeof entry.id === 'string')
		      .map((entry) => ({
		        id: entry.id,
		        enabled: entry.enabled === true,
		        available: entry.available !== false,
		        tools: Number.isFinite(entry.tools) ? entry.tools : 0,
		      }))
		    : []
		  return { servers, groups, defaultEnabled: false }
		}

		function targetKey(kind, id) {
		  return `${kind}:${id}`
		}

		function makeStore() {
		  const records = new Map()

		  function recordOf(sessionId) {
		    let record = records.get(sessionId)
		    if (record === undefined) {
		      record = {
		        snapshot: { status: 'idle', servers: [], groups: [], busy: {}, rowErrors: {}, open: false, error: '' },
		        listeners: new Set(),
		        loading: undefined,
		      }
		      records.set(sessionId, record)
		    }
		    return record
		  }

		  function getSnapshot(sessionId) {
		    return recordOf(sessionId).snapshot
		  }

		  function subscribe(sessionId, listener) {
		    const record = recordOf(sessionId)
		    record.listeners.add(listener)
		    return () => record.listeners.delete(listener)
		  }

		  function update(sessionId, patch) {
		    const record = recordOf(sessionId)
		    record.snapshot = { ...record.snapshot, ...patch }
		    for (const listener of [...record.listeners]) listener()
		  }

		  function applyPayload(sessionId, payload, error) {
		    const normalized = normalizePayload(payload)
		    const current = recordOf(sessionId).snapshot
		    const present = new Set([
		      ...normalized.servers.map((server) => targetKey('server', server.name)),
		      ...normalized.groups.map((group) => targetKey('group', group.id)),
		    ])
		    const rowErrors = {}
		    for (const [key, value] of Object.entries(current.rowErrors || {})) {
		      if (present.has(key)) rowErrors[key] = value
		    }
		    update(sessionId, {
		      status: 'ready',
		      servers: normalized.servers,
		      groups: normalized.groups,
		      defaultEnabled: normalized.defaultEnabled,
		      error: error || '',
		      busy: current.busy,
		      rowErrors,
		      open: current.open,
		    })
		  }

		  async function load(sessionId) {
		    const record = recordOf(sessionId)
		    if (record.loading !== undefined) return record.loading
		    if (record.snapshot.status === 'idle') update(sessionId, { status: 'loading' })
		    record.loading = (async () => {
		      try {
		        const payload = await requestJson(urlOf('/state', { sessionId }))
		        applyPayload(sessionId, payload)
		      } catch (error) {
		        const current = recordOf(sessionId).snapshot
		        const hasItems = current.servers.length > 0 || current.groups.length > 0
		        update(sessionId, { status: hasItems ? 'ready' : 'error', error: 'load' })
		      } finally {
		        recordOf(sessionId).loading = undefined
		      }
		    })()
		    return record.loading
		  }

		  function setOpen(sessionId, open) {
		    update(sessionId, { open })
		    if (open) void load(sessionId)
		  }

		  async function toggle(sessionId, kind, id, enabled) {
		    const record = recordOf(sessionId)
		    const key = targetKey(kind, id)
		    if (record.snapshot.busy[key]) return
		    const pendingErrors = { ...record.snapshot.rowErrors }
		    delete pendingErrors[key]
		    update(sessionId, { busy: { ...record.snapshot.busy, [key]: true }, rowErrors: pendingErrors })
		    const url = urlOf('/toggle')
		    try {
		      const payload = await requestJson(url, {
		        method: 'POST',
		        headers: { 'content-type': 'application/json' },
		        body: JSON.stringify({ sessionId, kind, id, enabled }),
		      })
		      const current = recordOf(sessionId).snapshot
		      const busy = { ...current.busy }
		      delete busy[key]
		      const rowErrors = { ...current.rowErrors }
		      delete rowErrors[key]
		      const normalized = normalizePayload(payload)
		      update(sessionId, {
		        status: 'ready',
		        servers: normalized.servers,
		        groups: normalized.groups,
		        busy,
		        rowErrors,
		        error: '',
		      })
		    } catch (error) {
		      const current = recordOf(sessionId).snapshot
		      const busy = { ...current.busy }
		      delete busy[key]
		      update(sessionId, { busy, rowErrors: { ...current.rowErrors, [key]: 'save' } })
		    }
		  }

		  return { getSnapshot, subscribe, load, setOpen, toggle }
		}

		function useMcp(store, sessionId) {
		  const subscribe = React.useCallback((listener) => store.subscribe(sessionId, listener), [store, sessionId])
		  const getSnapshot = React.useCallback(() => store.getSnapshot(sessionId), [store, sessionId])
		  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
		}

		function statusText(server, t) {
		  if (server.state === 'connected') return t('connectedTools').replace('{count}', String(server.toolCount))
		  if (server.state === 'connecting' || server.state === 'reconnecting') return t('connecting')
		  if (server.state === 'waiting-authorization' || server.state === 'waiting-credentials') return t('waitingAuth')
		  if (server.state === 'failed') return t('failed')
		  if (server.state === 'disabled') return t('disabled')
		  return server.available ? t('unknown') : t('disabled')
		}

		function groupLabel(groupId, t) {
		  const key = GROUP_LABEL_KEYS[groupId]
		  return key === undefined ? groupId : t(key)
		}

		function McpGatewayIcon() {
		  return h('svg', { className: 'dsh-mcp-chip-glyph', viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
		    h('path', { d: 'M5.25 1.75v2.5M10.75 1.75v2.5M3.5 4.25h9v2a4.5 4.5 0 0 1-9 0v-2Z', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round' }),
		    h('path', { d: 'M8 10.75v3.5', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }))
		}

		function McpChevronIcon() {
		  return h('svg', { className: 'dsh-mcp-chip-chevron', viewBox: '0 0 10 10', fill: 'none', 'aria-hidden': 'true' },
		    h('path', { d: 'm2.25 3.75 2.75 2.75 2.75-2.75', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round' }))
		}

		function McpAccessChip(props) {
		  const { t, mcpStore, sessionId } = props
		  const snapshot = useMcp(mcpStore, sessionId)
		  const enabledCount = snapshot.servers.filter((server) => server.enabled).length
		    + snapshot.groups.filter((group) => group.enabled).length

		  React.useEffect(() => {
		    void mcpStore.load(sessionId)
		    const timer = setInterval(() => { void mcpStore.load(sessionId) }, 5000)
		    return () => clearInterval(timer)
		  }, [mcpStore, sessionId])

		  const hasItems = snapshot.servers.length > 0 || snapshot.groups.length > 0
		  const checking = !hasItems && (snapshot.status === 'idle' || snapshot.status === 'loading')
		  const failed = !hasItems && snapshot.status === 'error'
		  const label = checking
		    ? t('chipChecking')
		    : failed
		      ? t('chipError')
		      : enabledCount === 0 ? t('chipOff') : t('chipOn').replace('{count}', String(enabledCount))
		  const title = checking
		    ? t('chipTitleChecking')
		    : failed
		      ? t('chipTitleError')
		      : enabledCount === 0 ? t('chipTitleOff') : t('chipTitleOn')
		  const safeSession = String(sessionId).replace(/[^\w-]/g, '')
		  return h('button', {
		    type: 'button',
		    className: 'dsh-mcp-chip',
		    'data-on': enabledCount > 0 ? '' : undefined,
		    'data-dsh-mcp-trigger': sessionId,
		    'aria-expanded': snapshot.open ? 'true' : 'false',
		    'aria-controls': `dsh-mcp-panel-${safeSession}`,
		    'aria-label': label + '. ' + title,
		    title,
		    style: { anchorName: `--dsh-tool-access-${safeSession}` },
		    onClick: () => mcpStore.setOpen(sessionId, !snapshot.open),
		  },
		  h(McpGatewayIcon),
		  h('span', { dir: 'auto' }, label),
		  h('span', { className: 'dsh-mcp-chip-dot', 'aria-hidden': 'true' }),
		  h(McpChevronIcon))
		}

		function McpAccessPanel(props) {
		  const { t, mcpStore, sessionId, useDocumentPortal } = props
		  const snapshot = useMcp(mcpStore, sessionId)
		  const panelRef = React.useRef(null)
		  const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : React.Fragment
		  const safeSession = String(sessionId).replace(/[^\w-]/g, '')

		  const close = React.useCallback((returnFocus) => {
		    mcpStore.setOpen(sessionId, false)
		    if (!returnFocus) return
		    requestAnimationFrame(() => {
		      const triggers = [...document.querySelectorAll('[data-dsh-mcp-trigger]')]
		      const trigger = triggers.find((element) => element.getAttribute('data-dsh-mcp-trigger') === sessionId)
		      trigger?.focus?.()
		    })
		  }, [mcpStore, sessionId])

		  React.useEffect(() => {
		    if (!snapshot.open) return undefined
		    void mcpStore.load(sessionId)
		    const timer = setInterval(() => { void mcpStore.load(sessionId) }, 2500)
		    return () => clearInterval(timer)
		  }, [mcpStore, sessionId, snapshot.open])

		  React.useEffect(() => {
		    if (!snapshot.open) return undefined
		    const onKeyDown = (event) => {
		      if (event.key !== 'Escape') return
		      event.preventDefault()
		      event.stopPropagation()
		      close(true)
		    }
		    const onPointerDown = (event) => {
		      const target = event.target
		      if (target instanceof Element
		        && (target.closest('.dsh-mcp-panel') !== null || target.closest('.dsh-mcp-chip') !== null)) return
		      close(false)
		    }
		    document.addEventListener('keydown', onKeyDown, true)
		    document.addEventListener('pointerdown', onPointerDown, true)
		    const frame = requestAnimationFrame(() => { panelRef.current?.focus() })
		    return () => {
		      cancelAnimationFrame(frame)
		      document.removeEventListener('keydown', onKeyDown, true)
		      document.removeEventListener('pointerdown', onPointerDown, true)
		    }
		  }, [snapshot.open, mcpStore, sessionId, close])

		  if (!snapshot.open) return null

		  function renderRow(kind, id, label, detail, checked, available, busy, failed, error) {
		    return h('div', { className: 'dsh-mcp-row', key: targetKey(kind, id), 'data-busy': busy ? '' : undefined },
		      h('div', { className: 'dsh-mcp-names' },
		        h('span', { className: 'dsh-mcp-name', dir: 'auto' }, label),
		        h('span', {
		          className: 'dsh-mcp-status',
		          'data-error': error || failed ? '' : undefined,
		          dir: 'auto',
		          role: error ? 'alert' : undefined,
		        }, busy ? t('saving') : error ? t('saveError').replace('{name}', label) : detail)),
		      h('button', {
		        type: 'button',
		        role: 'switch',
		        className: 'dsh-mcp-switch',
		        'aria-checked': checked ? 'true' : 'false',
		        'aria-label': (checked ? t('disableItem') : t('enableItem')).replace('{name}', label),
		        disabled: busy || !available,
		        onClick: () => { void mcpStore.toggle(sessionId, kind, id, !checked) },
		      }))
		  }

		  const serverRows = snapshot.servers.map((server) => {
		    const key = targetKey('server', server.name)
		    return renderRow(
		      'server', server.name, server.name, statusText(server, t), server.enabled, server.available,
		      snapshot.busy[key] === true, server.state === 'failed', snapshot.rowErrors[key] === 'save',
		    )
		  })
		  const groupRows = snapshot.groups.map((group) => {
		    const key = targetKey('group', group.id)
		    const label = groupLabel(group.id, t)
		    return renderRow(
		      'group', group.id, label,
		      t(group.tools === 1 ? 'toolCountOne' : 'toolCount').replace('{count}', String(group.tools)),
		      group.enabled, group.available,
		      snapshot.busy[key] === true, false, snapshot.rowErrors[key] === 'save',
		    )
		  })
		  const sections = []
		  if (serverRows.length > 0) {
		    sections.push(h('div', { className: 'dsh-mcp-section', key: 'servers' },
		      h('div', { className: 'dsh-mcp-section-title' }, t('mcpServersSection')),
		      h('div', { className: 'dsh-mcp-list' }, serverRows)))
		  }
		  if (groupRows.length > 0) {
		    sections.push(h('div', { className: 'dsh-mcp-section', key: 'groups' },
		      h('div', { className: 'dsh-mcp-section-title' }, t('groupsSection')),
		      h('div', { className: 'dsh-mcp-list' }, groupRows)))
		  }

		  const content = h(React.Fragment, null,
		    h('style', null, STYLE_TEXT),
		    h('section', {
		      ref: panelRef,
		      className: 'dsh-mcp-panel',
		      id: `dsh-mcp-panel-${safeSession}`,
		      role: 'dialog',
		      'aria-modal': 'false',
		      'aria-label': t('panelTitle'),
		      tabIndex: -1,
		      style: { positionAnchor: `--dsh-tool-access-${safeSession}` },
		    },
		    h('div', { className: 'dsh-mcp-panel-head' },
		      h('h3', { className: 'dsh-mcp-panel-title', dir: 'auto' }, t('panelTitle')),
		      h('button', {
		        type: 'button',
		        className: 'dsh-mcp-close',
		        'aria-label': t('close'),
		        title: t('close'),
		        onClick: () => close(true),
		      }, '×')),
		    h('p', { className: 'dsh-mcp-help', dir: 'auto' }, t('panelHelp')),
		    snapshot.error === 'load' ? h('p', { className: 'dsh-mcp-error', role: 'status' }, t('loadError')) : null,
		    sections.length > 0
		      ? sections
		      : snapshot.status === 'ready'
		        ? h('p', { className: 'dsh-mcp-empty', dir: 'auto' }, t('noItems'))
		        : snapshot.status === 'error'
		          ? null
		          : h('p', { className: 'dsh-mcp-empty', dir: 'auto' }, t('checking')),
		    h('p', { className: 'dsh-mcp-note', dir: 'auto' }, t('deniedNote'))))

		  return h(Portal, null, content)
		}

		const name = 'mcp-access-gate'
		const inject = ['slots', 'locale']

		function apply(ctx) {
		  ctx.effect(() => {
		    const undoEn = ctx.locale.register(NS, 'en', en)
		    const undoFallback = ctx.locale.register(NS, 'fa', en)
		    return () => {
		      undoFallback()
		      undoEn()
		    }
		  }, 'mcp-access-gate: strings')

		  const mcpStore = makeStore()

		  ctx.slots.inject('conversation.input.right', () => ctx.slots.register({
		    name: 'conversation.input.right',
		    id: 'mcp-access-chip',
		    order: 0,
		    locale: NS,
		    inject: () => ({ mcpStore }),
		  }, function McpChipSlot(props) {
		    return h(React.Fragment, null, h('style', null, STYLE_TEXT), h(McpAccessChip, props))
		  }))

		  // The overlay slot is part of the composer card. The panel itself portals
		  // to the application document and is fixed-positioned above the chip, so
		  // opening it never changes the chat/composer layout.
		  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
		    name: 'conversation.input.overlay',
		    id: 'mcp-access-panel',
		    order: 5,
		    locale: NS,
		    inject: () => ({ mcpStore }),
		  }, McpAccessPanel))
		}
		exports.apply = apply;
		exports.inject = inject;
		exports.name = name;
		return module.exports;
	}
});
