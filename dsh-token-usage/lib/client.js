window.__ModuleLoader__.load({
  id: "@dsh-local/view-be2bc498-67b4-46d9-a75b-df8303ad7958",
  factory(require) {
    'use strict';
    const React = require('react');
/**
 * Browser half of the per-model session token usage bundle.
 *
 * The page renders entirely inside the host's existing `main` and
 * `sidebar.panellist` slots. It reads the Host-computed projection delivered by
 * the ordinary Session list and live control stream: there is no polling,
 * second store, transport call of its own, or DOM access outside this view.
 */

const name = 'token-usage-by-model'
const inject = ['slots', 'locale', 'sessions', 'layout']

const PANEL_ID = '@dsh-local/view-be2bc498-67b4-46d9-a75b-df8303ad7958'
const LOCALE_NAMESPACE = 'viewBe2bc498.tokenUsage'
const TOKEN_USAGE_KEY = 'viewBe2bc498TokenUsageByModel'
const ALL_PROVIDERS = '__all_providers__'

function selectedDays(now = Date.now()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now)
  return [0, 1, 7].map(offset => new Date(Date.parse(`${today}T12:00:00Z`) - offset * 86400000).toISOString().slice(0, 10))
}

function periodTotals(entries, days, provider = ALL_PROVIDERS) {
  return days.map(day => entries.reduce((sum, entry) => {
    const models = entry.snapshot?.values?.[TOKEN_USAGE_KEY]?.days?.find(row => row.day === day)?.models ?? []
    return sum + models
      .filter(row => provider === ALL_PROVIDERS || row.provider === provider)
      .reduce((total, row) => total + totalOf(row), 0)
  }, 0))
}

const localeDictionaries = {
  en: {
    'nav.label': 'Token usage',
    'page.title': 'Token usage by model',
    'page.subtitle': 'Actual recorded usage across every session in this app. It updates automatically as sessions continue.',
    'back': 'Back to conversation',
    'refresh': 'Refresh',
    'refreshing': 'Refreshing…',
    'overview.aria': 'Token usage summary',
    'overview.sessions': 'Sessions',
    'overview.sessionsWithUsage': '{count} with recorded usage',
    'overview.models': 'Models',
    'overview.input': 'Input',
    'overview.output': 'Output',
    'overview.cache': 'Cache',
    'overview.cacheHint': 'Read {read} · Write {write}',
    'overview.partial': 'Totals include only sessions whose usage is loaded. The remaining rows are loading, unavailable, or awaiting retry.',
    'sessions.heading': 'Sessions',
    'sessions.order': 'Running first · most recent activity',
    'session.models': 'Models: {count}',
    'session.total': '{count} tokens',
    'session.running': 'Running',
    'session.id': 'Session ID',
    'session.noUsage': 'No model token usage has been recorded for this session.',
    'origin.subagent': 'Subagent',
    'origin.side': 'Side conversation',
    'origin.rewind': 'Rewind',
    'col.model': 'Model',
    'col.input': 'Input',
    'col.output': 'Output',
    'col.cacheRead': 'Cache read',
    'col.cacheWrite': 'Cache write',
    'col.total': 'Total',
    'model.unknown': 'Unknown model',
    'note.input': 'Input is uncached input. Cache reads and cache writes are shown separately.',
    'note.source': 'Counts come from provider-reported usage recorded in each session’s event log. Failed attempts and retries count when they recorded usage.',
    'state.loading': 'Loading sessions…',
    'state.loadingUsage': 'Loading usage…',
    'state.unavailable': 'Usage could not be loaded for this session.',
    'state.migration': 'Usage is unavailable until this session is migrated.',
    'state.retry': 'Retry',
    'state.emptyTitle': 'No sessions yet',
    'state.emptyBody': 'Start a conversation and its recorded token usage will appear here.',
    'state.noData': 'No recorded model usage is available yet.',
    'state.loadError': 'The session list could not be refreshed. Showing the last known sessions.',
    'a11y.session': 'Token usage for {title}',
  },
  zh: {
    'nav.label': 'Token 用量',
    'page.title': '按模型统计的 Token 用量',
    'page.subtitle': '本应用中所有会话真实记录的用量；会话继续运行时自动更新。',
    'back': '返回对话',
    'refresh': '刷新',
    'refreshing': '正在刷新…',
    'overview.aria': 'Token 用量摘要',
    'overview.sessions': '会话',
    'overview.sessionsWithUsage': '{count} 个有记录用量',
    'overview.models': '模型',
    'overview.input': '输入',
    'overview.output': '输出',
    'overview.cache': '缓存',
    'overview.cacheHint': '读取 {read} · 写入 {write}',
    'overview.partial': '合计只包含已加载用量的会话；其余行正在加载、不可用或等待重试。',
    'sessions.heading': '会话',
    'sessions.order': '运行中优先 · 最近活动在前',
    'session.models': '模型：{count}',
    'session.total': '{count} 个 Token',
    'session.running': '运行中',
    'session.id': '会话 ID',
    'session.noUsage': '此会话尚未记录模型 Token 用量。',
    'origin.subagent': '子代理',
    'origin.side': '旁支对话',
    'origin.rewind': '回退',
    'col.model': '模型',
    'col.input': '输入',
    'col.output': '输出',
    'col.cacheRead': '缓存读取',
    'col.cacheWrite': '缓存写入',
    'col.total': '总计',
    'model.unknown': '未知模型',
    'note.input': '输入为非缓存输入；缓存读取与缓存写入单独显示。',
    'note.source': '数字来自模型提供方记录在各会话事件日志中的用量。已记录用量的失败尝试和重试也计入。',
    'state.loading': '正在加载会话…',
    'state.loadingUsage': '正在加载用量…',
    'state.unavailable': '无法加载此会话的用量。',
    'state.migration': '此会话完成迁移前无法查看用量。',
    'state.retry': '重试',
    'state.emptyTitle': '还没有会话',
    'state.emptyBody': '开始对话后，其记录的 Token 用量会显示在这里。',
    'state.noData': '尚无已记录的模型用量。',
    'state.loadError': '无法刷新会话列表。当前显示最近已知的会话。',
    'a11y.session': '{title} 的 Token 用量',
  },
}
// English is also the fallback dictionary for every other UI locale.
localeDictionaries.fa = localeDictionaries.en

Object.assign(localeDictionaries.en, {
  'page.title': 'Token usage · providers & models',
  'page.subtitle': 'Recorded usage across every session in this app. Choose a provider to filter the daily totals, summary, and session tables. Calendar days use Tehran time.',
  'period.0': 'Today', 'period.1': 'Yesterday', 'period.2': 'Seven days ago',
  'sessions.heading': 'Session usage by provider and model',
  'session.includesSubagents': 'Session total includes its subagents.',
  'state.noData': 'No usage has been recorded for the selected provider in this app yet.',
  'provider.label': 'Provider',
  'provider.selectAria': 'Filter token usage by provider',
  'provider.all': 'All providers',
  'provider.unknown': 'Unknown provider',
})
Object.assign(localeDictionaries.zh, {
  'page.title': 'Token 用量 · 提供商与模型',
  'page.subtitle': '本应用中各会话记录的用量。选择提供商会筛选每日统计、摘要和会话表格；按德黑兰日历日统计。',
  'period.0': '今天', 'period.1': '昨天', 'period.2': '七天前',
  'sessions.heading': '会话累计用量',
  'session.includesSubagents': '会话总量包含子代理用量。',
  'state.noData': '本应用中所选提供商尚无用量记录。',
  'provider.label': '提供商',
  'provider.selectAria': '按提供商筛选 Token 用量',
  'provider.all': '全部提供商',
  'provider.unknown': '未知提供商',
})

const STYLE_TEXT = `
.tum-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  box-sizing: border-box;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 1.55;
}
.tum-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  scrollbar-gutter: stable;
}
.tum-content {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: calc(1080px + 2 * clamp(24px, 4vw, 48px));
  min-height: 100%;
  margin: 0 auto;
  padding: 0 clamp(24px, 4vw, 48px) 48px;
}
.tum-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-top: 28px;
  margin-bottom: 24px;
}
[data-platform='darwin'] .tum-heading {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.tum-headingMain {
  min-width: 0;
}
.tum-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 7px;
  margin-inline-start: -6px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
}
.tum-backGlyph {
  flex: none;
}
[dir='rtl'] .tum-backGlyph {
  transform: scaleX(-1);
}
.tum-pageTitle {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  line-height: 28px;
}
.tum-subtitle {
  max-width: 78ch;
  margin: 5px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}
.tum-headingActions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.tum-providerPicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}
.tum-providerSelect {
  box-sizing: border-box;
  height: 32px;
  max-width: min(280px, 45vw);
  padding-block: 0;
  padding-inline: 10px 28px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  text-overflow: ellipsis;
  cursor: pointer;
}
.tum-refresh {
  box-sizing: border-box;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 20px;
  white-space: nowrap;
  cursor: pointer;
}
.tum-refresh:disabled {
  color: var(--dsw-alias-label-secondary);
  cursor: default;
}
.tum-refreshGlyph {
  flex: none;
}
.tum-spin {
  animation: tum-spin 0.9s linear infinite;
}
@keyframes tum-spin {
  to { transform: rotate(360deg); }
}
.tum-back:focus-visible,
.tum-refresh:focus-visible,
.tum-providerSelect:focus-visible,
.tum-retry:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 2px;
}
.tum-alert {
  box-sizing: border-box;
  margin: 0 0 16px;
  padding: 10px 14px;
  border: 0.5px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 20px;
}
.tum-overview {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
  margin-bottom: 28px;
}
.tum-stat {
  box-sizing: border-box;
  min-width: 0;
  padding: 14px 16px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.tum-statLabel {
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
}
.tum-periods .tum-stat {
  border-block-start: 4px solid var(--tum-accent);
  background: linear-gradient(color-mix(in srgb, var(--tum-accent) 9%, transparent), color-mix(in srgb, var(--tum-accent) 3%, transparent)), var(--dsw-alias-bg-layer-1);
}
.tum-periods .tum-stat:nth-child(1) { --tum-accent: var(--dsw-alias-brand-primary); }
.tum-periods .tum-stat:nth-child(2) { --tum-accent: var(--dsw-alias-state-success-primary); }
.tum-periods .tum-stat:nth-child(3) { --tum-accent: var(--dsw-alias-state-warn-primary); }
.tum-table th:nth-child(2), .tum-table td:nth-child(2) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); }
.tum-table th:nth-child(3), .tum-table td:nth-child(3) { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, transparent); }
.tum-totalCell { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent); }
.tum-statValue {
  margin: 4px 0 0;
  font-size: 24px;
  font-weight: 500;
  line-height: 32px;
  font-variant-numeric: tabular-nums;
}
.tum-statHint {
  margin: 3px 0 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.tum-partial {
  grid-column: 1 / -1;
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.tum-sectionBar {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px 16px;
  margin-bottom: 10px;
}
.tum-sectionTitle {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}
.tum-sectionOrder {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.tum-sessionList {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tum-children {
  padding: 14px;
  padding-inline-start: 24px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-2);
}
.tum-session {
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
}
.tum-sessionHead {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 15px 18px 13px;
  padding-inline-start: 40px;
  cursor: pointer;
  list-style: none;
}
.tum-sessionHead::-webkit-details-marker { display: none; }
.tum-sessionHead::before {
  content: '+';
  position: absolute;
  inset-inline-start: 16px;
  top: 15px;
  color: var(--dsw-alias-label-secondary);
}
.tum-session[open] > .tum-sessionHead {
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
}
.tum-session[open] > .tum-sessionHead::before { content: '−'; }
.tum-sessionHead:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: -3px;
}
.tum-sessionTotal {
  margin-inline-start: auto;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.tum-sessionTitleRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 9px;
  min-width: 0;
}
.tum-sessionTitle {
  min-width: 0;
  margin: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  font-weight: 500;
  line-height: 22px;
  overflow-wrap: anywhere;
}
.tum-running,
.tum-origin {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 18px;
  white-space: nowrap;
}
.tum-running {
  border-color: var(--dsw-alias-state-success-primary);
  color: var(--dsw-alias-state-success-primary);
}
.tum-runningDot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary);
}
.tum-sessionMeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 6px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.tum-metaDot {
  color: var(--dsw-alias-border-l2);
}
.tum-sessionId {
  padding: 1px 5px;
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 16px;
}
.tum-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: auto;
  font-size: 13px;
  line-height: 20px;
}
.tum-tableWrap {
  overflow-x: auto;
}
.tum-table th {
  padding: 8px 14px;
  border-bottom: 0.5px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-weight: 500;
  text-align: end;
  white-space: nowrap;
}
.tum-table th:first-child {
  padding-inline-start: 18px;
  text-align: start;
}
.tum-table th:last-child {
  padding-inline-end: 18px;
}
.tum-table td {
  padding: 11px 14px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-primary);
  text-align: end;
  vertical-align: top;
  white-space: nowrap;
}
.tum-table tbody tr:first-child td {
  border-top: 0;
}
.tum-table td:first-child {
  padding-inline-start: 18px;
  text-align: start;
  white-space: normal;
}
.tum-table td:last-child {
  padding-inline-end: 18px;
}
.tum-modelCell {
  min-width: 180px;
}
.tum-modelName {
  display: block;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.tum-modelNameUnknown {
  color: var(--dsw-alias-label-secondary);
  font-style: italic;
  font-weight: 400;
}
.tum-provider {
  display: block;
  margin-top: 1px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  overflow-wrap: anywhere;
}
.tum-num {
  font-variant-numeric: tabular-nums;
}
.tum-zero {
  color: var(--dsw-alias-label-secondary);
}
.tum-totalCell {
  font-weight: 500;
}
.tum-sessionState,
.tum-sessionEmpty {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 15px 18px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
}
.tum-sessionError {
  flex-wrap: wrap;
}
.tum-sessionErrorText {
  flex: 1 1 220px;
  min-width: 0;
}
.tum-retry {
  flex: none;
  height: 28px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.tum-spinner {
  box-sizing: border-box;
  flex: none;
  width: 16px;
  height: 16px;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: tum-spin 0.9s linear infinite;
}
.tum-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 260px;
  padding: 40px 20px 72px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 20px;
  text-align: center;
}
.tum-stateGlyph {
  color: var(--dsw-alias-label-secondary);
  opacity: 0.75;
}
.tum-stateTitle {
  margin: 2px 0 0;
  color: var(--dsw-alias-label-primary);
  font-size: 16px;
  font-weight: 500;
  line-height: 24px;
}
.tum-stateBody {
  max-width: 46ch;
  margin: 0;
}
.tum-notes {
  display: grid;
  gap: 6px;
  margin-top: 28px;
  padding-top: 16px;
  border-top: 0.5px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
}
.tum-notes p {
  max-width: 92ch;
  margin: 0;
}
.tum-srOnly {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
@media (hover: hover) {
  .tum-back:hover {
    background: var(--dsw-alias-bg-layer-2);
    color: var(--dsw-alias-label-primary);
  }
  .tum-refresh:not(:disabled):hover,
  .tum-retry:hover {
    background: var(--dsw-alias-bg-layer-2);
  }
}
@media (max-width: 767px) {
  .tum-content {
    padding-inline: 20px;
  }
  .tum-overview {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tum-table,
  .tum-table tbody,
  .tum-table tr,
  .tum-table td {
    display: block;
  }
  .tum-table thead {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
  .tum-table tbody tr {
    padding: 12px 16px;
    border-top: 0.5px solid var(--dsw-alias-border-l1);
  }
  .tum-table tbody tr:first-child {
    border-top: 0;
  }
  .tum-table td,
  .tum-table td:first-child,
  .tum-table td:last-child {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 4px 0;
    border: 0;
    text-align: end;
    white-space: normal;
  }
  .tum-table td::before {
    flex: none;
    color: var(--dsw-alias-label-secondary);
    content: attr(data-label);
    font-size: 12px;
    font-weight: 400;
    text-align: start;
  }
  .tum-table td.tum-modelCell {
    display: block;
    min-width: 0;
    padding: 0 0 8px;
    text-align: start;
  }
  .tum-table td.tum-modelCell::before {
    content: none;
  }
  .tum-table td:last-child {
    padding-bottom: 0;
  }
  .tum-totalCell {
    margin-top: 3px;
  }
}
@media (max-width: 520px) {
  .tum-heading {
    margin-bottom: 20px;
  }
  .tum-headingActions {
    width: 100%;
  }
  .tum-providerPicker {
    flex: 1 1 220px;
  }
  .tum-providerSelect {
    flex: 1;
    max-width: none;
  }
  .tum-refresh {
    width: 100%;
  }
  .tum-overview {
    gap: 10px;
    margin-bottom: 24px;
  }
  .tum-stat {
    padding: 12px;
  }
  .tum-statValue {
    font-size: 21px;
    line-height: 28px;
  }
  .tum-sessionHead {
    padding: 13px 14px 11px;
    padding-inline-start: 40px;
  }
  .tum-sessionState,
  .tum-sessionEmpty {
    padding: 13px 14px;
  }
  .tum-table tbody tr {
    padding: 11px 14px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tum-spin,
  .tum-spinner {
    animation: none;
  }
}
`

function h(type, props, ...children) {
  return React.createElement(type, props, ...children)
}

function BackIcon() {
  return h('svg', {
    className: 'tum-backGlyph',
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: 'false',
  },
  h('path', { d: 'M9.5 3.25 4.75 8l4.75 4.75' }),
  h('path', { d: 'M5.5 8h6' }))
}

function RefreshIcon({ className }) {
  return h('svg', {
    className,
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.45,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: 'false',
  },
  h('path', { d: 'M13.25 8a5.25 5.25 0 1 1-1.56-3.73' }),
  h('path', { d: 'M13.25 2.9v3.2h-3.2' }))
}

function UsageGlyph({ size = 18, active = false }) {
  return h('svg', {
    width: size,
    height: size,
    viewBox: '0 0 20 20',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: active ? 1.8 : 1.6,
    strokeLinecap: 'round',
    'aria-hidden': true,
    focusable: 'false',
  },
  h('path', { d: 'M4.25 16v-5.2' }),
  h('circle', { cx: 4.25, cy: 8.75, r: 1.45, fill: 'currentColor', stroke: 'none' }),
  h('path', { d: 'M10 16V7.9' }),
  h('circle', { cx: 10, cy: 4.9, r: 1.45, fill: 'currentColor', stroke: 'none' }),
  h('path', { d: 'M15.75 16V4.8' }),
  h('circle', { cx: 15.75, cy: 2.5, r: 1.45, fill: 'currentColor', stroke: 'none' }))
}

function formatCount(value, locale, compact = false) {
  try {
    return new Intl.NumberFormat(locale, compact
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { maximumFractionDigits: 0 }).format(value)
  } catch {
    return String(value)
  }
}

function totalOf(row) {
  return row.inputTokens + row.outputTokens + row.cacheReadTokens + row.cacheWriteTokens
}

/** Distinct recorded providers, sorted with a possible unknown-provider row last. */
function providersFromEntries(entries) {
  const providers = new Set()
  for (const entry of entries) {
    for (const row of entry.usage ?? []) {
      if (typeof row.provider === 'string') providers.add(row.provider)
    }
  }
  return [...providers].sort((left, right) => {
    if (left === '') return 1
    if (right === '') return -1
    return left < right ? -1 : left > right ? 1 : 0
  })
}

function modelsForProvider(models, provider = ALL_PROVIDERS) {
  return provider === ALL_PROVIDERS ? models : models.filter(row => row.provider === provider)
}

/** Filter only the displayed rows; missing projection markers stay missing. */
function entriesForProvider(entries, provider = ALL_PROVIDERS) {
  if (provider === ALL_PROVIDERS) return entries
  return entries.map(entry => entry.usage === undefined
    ? entry
    : { ...entry, usage: modelsForProvider(entry.usage, provider) })
}

function modelsFromSnapshot(snapshot) {
  const value = snapshot?.values?.[TOKEN_USAGE_KEY]
  if (value === undefined) return undefined
  if (value === null || typeof value !== 'object' || !Array.isArray(value.models)) return []
  return value.models.filter(row => row !== null && typeof row === 'object'
    && typeof row.provider === 'string' && typeof row.model === 'string'
    && Number.isFinite(row.inputTokens) && Number.isFinite(row.outputTokens)
    && Number.isFinite(row.cacheReadTokens) && Number.isFinite(row.cacheWriteTokens))
}

function timestampOf(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * The Session list's activity timestamp: the durable prompt time maintained
 * by DSH's Session Controller. The Client projection must not invent recency.
 */
function sessionActivityTime(summary) {
  return timestampOf(summary?.updatedAt)
}

/**
 * Running Sessions are always the first group. Within each group, newer
 * recorded activity comes first; equal values keep the catalog's order.
 */
function sortSessionEntries(entries) {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => {
      const runningDifference = Number(right.entry.summary.running === true)
        - Number(left.entry.summary.running === true)
      if (runningDifference !== 0) return runningDifference
      const activityDifference = timestampOf(right.entry.activityAt) - timestampOf(left.entry.activityAt)
      if (activityDifference !== 0) return activityDifference
      return left.index - right.index
    })
    .map(item => item.entry)
}

function modelKey(row) {
  return `${row.provider}\u0000${row.model}`
}

function shortSessionId(id) {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id
}

function originLabel(origin, t) {
  if (origin === 'subagent') return t('origin.subagent')
  if (origin === 'side') return t('origin.side')
  if (origin === 'rewind') return t('origin.rewind')
  return undefined
}

function StatCard({ label, value, hint, title }) {
  return h('div', { className: 'tum-stat', title },
    h('p', { className: 'tum-statLabel' }, label),
    h('p', { className: 'tum-statValue' }, value),
    hint === undefined ? null : h('p', { className: 'tum-statHint' }, hint))
}

function ModelTable({ models, sessionTitle, t, locale }) {
  return h('div', { className: 'tum-tableWrap' }, h('table', {
    className: 'tum-table',
    'aria-label': t('a11y.session', { title: sessionTitle }),
  },
  h('thead', null, h('tr', null,
    h('th', { scope: 'col' }, t('col.model')),
    h('th', { scope: 'col' }, t('col.input')),
    h('th', { scope: 'col' }, t('col.output')),
    h('th', { scope: 'col' }, t('col.cacheRead')),
    h('th', { scope: 'col' }, t('col.total')))),
  h('tbody', null, models.map((row, index) => {
    const total = totalOf(row)
    const unknown = row.model.length === 0
    return h('tr', { key: `${index}:${modelKey(row)}` },
      h('td', { className: 'tum-modelCell' },
        h('span', {
          className: unknown ? 'tum-modelName tum-modelNameUnknown' : 'tum-modelName',
        }, unknown ? t('model.unknown') : row.model),
        row.provider.length === 0 ? null : h('span', { className: 'tum-provider' }, row.provider)),
      h('td', {
        className: row.inputTokens === 0 ? 'tum-num tum-zero' : 'tum-num',
        'data-label': t('col.input'),
      }, formatCount(row.inputTokens, locale)),
      h('td', {
        className: row.outputTokens === 0 ? 'tum-num tum-zero' : 'tum-num',
        'data-label': t('col.output'),
      }, formatCount(row.outputTokens, locale)),
      h('td', {
        className: row.cacheReadTokens === 0 ? 'tum-num tum-zero' : 'tum-num',
        'data-label': t('col.cacheRead'),
      }, formatCount(row.cacheReadTokens, locale)),
      h('td', {
        className: total === 0 ? 'tum-num tum-totalCell tum-zero' : 'tum-num tum-totalCell',
        'data-label': t('col.total'),
      }, formatCount(total, locale)))
  }))))
}

function groupSessionEntries(entries) {
  const nodes = new Map(entries.map(entry => [entry.id, { entry, children: [] }]))
  const roots = []
  for (const node of nodes.values()) {
    const parentId = node.entry.summary.origin === 'subagent' ? node.entry.summary.parentId : undefined
    let ancestor = nodes.get(parentId)
    const visited = new Set([node.entry.id])
    while (ancestor && !visited.has(ancestor.entry.id)) {
      visited.add(ancestor.entry.id)
      ancestor = ancestor.entry.summary.origin === 'subagent'
        ? nodes.get(ancestor.entry.summary.parentId) : undefined
    }
    if (nodes.has(parentId) && !ancestor) nodes.get(parentId).children.push(node)
    else roots.push(node)
  }
  const visible = node => {
    node.children = node.children.filter(visible)
    return node.entry.usage === undefined || node.entry.usage.length > 0 || node.children.length > 0
  }
  return roots.filter(visible)
}

function sessionTreeTotal(node) {
  if (node.entry.usage === undefined) return undefined
  let total = node.entry.usage.reduce((sum, row) => sum + totalOf(row), 0)
  for (const child of node.children) {
    const childTotal = sessionTreeTotal(child)
    if (childTotal === undefined) return undefined
    total += childTotal
  }
  return total
}

function SessionCard({ node, t, locale, onRetry }) {
  const { entry, children } = node
  const { id, summary, snapshot, usage } = entry
  const title = summary.displayTitle
  const headingId = React.useId()
  const origin = originLabel(summary.origin, t)
  const modelCount = usage === undefined ? undefined : usage.length
  const total = sessionTreeTotal(node)

  let content
  if (usage !== undefined) {
    content = usage.length === 0
      ? h('p', { className: 'tum-sessionEmpty' }, t('session.noUsage'))
      : h(ModelTable, { models: usage, sessionTitle: title, t, locale })
  } else if (snapshot?.state === 'error') {
    content = h('div', { className: 'tum-sessionState tum-sessionError' },
      h('span', { className: 'tum-sessionErrorText' }, t('state.unavailable')),
      h('button', { type: 'button', className: 'tum-retry', onClick: () => onRetry(id) }, t('state.retry')))
  } else if (snapshot?.state === 'migration-required') {
    content = h('div', { className: 'tum-sessionState tum-sessionError' },
      h('span', { className: 'tum-sessionErrorText' }, t('state.migration')),
      h('button', { type: 'button', className: 'tum-retry', onClick: () => onRetry(id) }, t('state.retry')))
  } else if (snapshot?.state === 'ready') {
    content = h('p', { className: 'tum-sessionEmpty' }, t('state.noData'))
  } else {
    content = h('div', { className: 'tum-sessionState', role: 'status' },
      h('span', { className: 'tum-spinner', 'aria-hidden': true }),
      h('span', null, t('state.loadingUsage')))
  }

  return h('details', { className: 'tum-session', 'aria-labelledby': headingId },
    h('summary', { className: 'tum-sessionHead' },
      h('div', { className: 'tum-sessionTitleRow' },
        h('span', { className: 'tum-sessionTitle', id: headingId, title }, title),
        summary.running === true
          ? h('span', { className: 'tum-running' },
            h('span', { className: 'tum-runningDot', 'aria-hidden': true }), t('session.running'))
          : null,
        origin === undefined ? null : h('span', { className: 'tum-origin' }, origin),
        h('span', { className: 'tum-sessionTotal' }, total === undefined
          ? t(snapshot?.state === 'error' || snapshot?.state === 'migration-required' ? 'state.unavailable' : 'state.loadingUsage')
          : t('session.total', { count: formatCount(total, locale) }))),
      h('div', { className: 'tum-sessionMeta' },
        modelCount === undefined ? null : h('span', null, t('session.models', { count: formatCount(modelCount, locale) })),
        modelCount === undefined ? null : h('span', { className: 'tum-metaDot', 'aria-hidden': true }, '·'),
        h('code', {
          className: 'tum-sessionId',
          title: id,
          'aria-label': `${t('session.id')}: ${id}`,
        }, shortSessionId(id)))),
    content,
    children.length === 0 ? null : h('section', { className: 'tum-children', 'aria-label': t('origin.subagent') },
      h('p', { className: 'tum-sectionOrder' }, t('session.includesSubagents')),
      h('ul', { className: 'tum-sessionList' }, children.map(child => h('li', { key: child.entry.id },
        h(SessionCard, { node: child, t, locale, onRetry }))))))
}

function TokenUsagePage(props) {
  const { useSessions, t: propsT } = props
  const runtime = props.__tokenUsageRuntime
  const t = propsT ?? runtime.translate
  const sessions = runtime.sessions
  const layout = runtime.layout
  const localeSnapshot = React.useSyncExternalStore(
    runtime.subscribeLocale,
    runtime.getLocaleSnapshot,
    runtime.getLocaleSnapshot,
  )
  const locale = localeSnapshot.active
  const state = useSessions(snapshot => snapshot)
  const [refreshing, setRefreshing] = React.useState(true)
  const [refreshError, setRefreshError] = React.useState(false)
  const [now, setNow] = React.useState(Date.now)
  const [selectedProvider, setSelectedProvider] = React.useState(ALL_PROVIDERS)
  const mounted = React.useRef(true)

  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])

  React.useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const refreshList = React.useCallback(() => {
    if (mounted.current) {
      setRefreshError(false)
      setRefreshing(true)
    }
    let operation
    try {
      operation = Promise.resolve(sessions.refresh())
    } catch (error) {
      operation = Promise.reject(error)
    }
    operation.catch(() => {
      if (mounted.current) setRefreshError(true)
    }).finally(() => {
      if (mounted.current) setRefreshing(false)
    })
  }, [sessions])

  React.useEffect(() => {
    refreshList()
  }, [refreshList])

  const entries = React.useMemo(() => {
    const result = []
    const listed = new Set(state.ids)
    const extraIds = Object.keys(state.byId)
      .filter(id => !listed.has(id))
      .sort((left, right) => (state.byId[right]?.updatedAt ?? 0) - (state.byId[left]?.updatedAt ?? 0))
    for (const id of [...state.ids, ...extraIds]) {
      const summary = state.byId[id]
      if (summary === undefined) continue
      const snapshot = state.projectionsBySession[id]
      result.push({
        id,
        summary,
        snapshot,
        usage: modelsFromSnapshot(snapshot),
        activityAt: sessionActivityTime(summary),
      })
    }
    return sortSessionEntries(result)
  }, [state])

  const providerOptions = React.useMemo(() => providersFromEntries(entries), [entries])
  const activeProvider = selectedProvider === ALL_PROVIDERS || providerOptions.includes(selectedProvider)
    ? selectedProvider
    : ALL_PROVIDERS
  const scopedEntries = React.useMemo(
    () => entriesForProvider(entries, activeProvider),
    [entries, activeProvider],
  )

  // Cold list rows only carry a projection checkpoint when one already exists.
  // Fill each missing value through the Controller's existing read-only
  // projections RPC. The loaded value then lives in DSH's own projection store,
  // so later live events update it in place through the control stream.
  React.useEffect(() => {
    const pending = entries
      .filter(entry => entry.usage === undefined
        && (entry.snapshot === undefined || entry.snapshot.state === 'idle'))
      .map(entry => entry.id)
    if (pending.length === 0) return undefined
    let cancelled = false
    void (async () => {
      for (const id of pending) {
        if (cancelled) return
        try {
          await sessions.refreshProjections(id)
        } catch {
          // The Controller exposes ordinary Remote failures through the row's
          // projection state; this guard only keeps a rejected request from
          // becoming an unhandled rejection in the page.
        }
      }
    })()
    return () => { cancelled = true }
  }, [entries, sessions])

  const aggregate = React.useMemo(() => {
    let withUsage = 0
    let input = 0
    let output = 0
    let cacheRead = 0
    let cacheWrite = 0
    const seenModels = new Set()
    for (const entry of scopedEntries) {
      if (entry.usage === undefined) continue
      if (entry.usage.length > 0) withUsage++
      for (const row of entry.usage) {
        seenModels.add(modelKey(row))
        input += row.inputTokens
        output += row.outputTokens
        cacheRead += row.cacheReadTokens
        cacheWrite += row.cacheWriteTokens
      }
    }
    return { withUsage, models: seenModels.size, input, output, cacheRead, cacheWrite }
  }, [scopedEntries])

  const retry = React.useCallback((id) => {
    try {
      void Promise.resolve(sessions.refreshProjections(id)).catch(() => {})
    } catch {
      // A synchronous failure leaves the row in its existing actionable state.
    }
  }, [sessions])

  const refreshEverything = React.useCallback(() => {
    refreshList()
    for (const entry of entries) {
      if (entry.usage === undefined
        && (entry.snapshot?.state === 'error' || entry.snapshot?.state === 'migration-required')) {
        retry(entry.id)
      }
    }
  }, [entries, refreshList, retry])

  const loadingPage = state.phase === 'pending' && entries.length === 0
  const incomplete = entries.some(entry => entry.usage === undefined)
  const days = selectedDays(now)
  const totals = periodTotals(entries, days, activeProvider)
  const visibleEntries = groupSessionEntries(scopedEntries)

  let body
  if (loadingPage) {
    body = h('div', { className: 'tum-state', role: 'status' },
      h('span', { className: 'tum-spinner', 'aria-hidden': true }),
      h('p', { className: 'tum-stateBody' }, t('state.loading')))
  } else if (entries.length === 0) {
    body = h('div', { className: 'tum-state' },
      h('span', { className: 'tum-stateGlyph' }, h(UsageGlyph, { size: 34, active: false })),
      h('h2', { className: 'tum-stateTitle' }, t('state.emptyTitle')),
      h('p', { className: 'tum-stateBody' }, t('state.emptyBody')))
  } else {
    body = [
      h('section', { key: 'periods', className: 'tum-overview tum-periods', 'aria-label': t('overview.aria') },
        ...days.map((day, index) => h(StatCard, {
          key: day, label: t(`period.${index}`),
          value: t('session.total', { count: formatCount(totals[index], locale) }),
          hint: `${day} · Asia/Tehran`,
        })),
        incomplete ? h('p', { className: 'tum-partial', role: 'note' }, t('overview.partial')) : null),
      h('section', { key: 'overview', className: 'tum-overview', 'aria-label': t('overview.aria') },
        h(StatCard, {
          label: t('overview.sessions'),
          value: formatCount(aggregate.withUsage, locale),
          hint: t('overview.sessionsWithUsage', { count: formatCount(aggregate.withUsage, locale) }),
        }),
        h(StatCard, { label: t('overview.models'), value: formatCount(aggregate.models, locale) }),
        h(StatCard, {
          label: t('overview.input'),
          value: formatCount(aggregate.input, locale, true),
          title: formatCount(aggregate.input, locale),
        }),
        h(StatCard, {
          label: t('overview.output'),
          value: formatCount(aggregate.output, locale, true),
          title: formatCount(aggregate.output, locale),
        }),
        h(StatCard, {
          label: t('overview.cache'),
          value: formatCount(aggregate.cacheRead + aggregate.cacheWrite, locale, true),
          hint: t('overview.cacheHint', {
            read: formatCount(aggregate.cacheRead, locale, true),
            write: formatCount(aggregate.cacheWrite, locale, true),
          }),
          title: `${formatCount(aggregate.cacheRead, locale)} + ${formatCount(aggregate.cacheWrite, locale)}`,
        }),
        incomplete
          ? h('p', { key: 'partial', className: 'tum-partial', role: 'note' }, t('overview.partial'))
          : null),
      h('div', { key: 'section-bar', className: 'tum-sectionBar' },
        h('h2', { className: 'tum-sectionTitle' }, t('sessions.heading')),
        h('span', { className: 'tum-sectionOrder' }, t('sessions.order'))),
      h('ul', { key: 'sessions', className: 'tum-sessionList' },
        !incomplete && visibleEntries.length === 0
          ? h('li', { className: 'tum-sessionEmpty' }, t('state.noData')) : null,
        visibleEntries.map(node => h('li', { key: node.entry.id },
          h(SessionCard, { node, t, locale, onRetry: retry })))),
      h('footer', { key: 'notes', className: 'tum-notes' },
        h('p', null, t('note.source')),
        h('p', null, t('note.input'))),
    ]
  }

  return h(React.Fragment, null,
    h('style', null, STYLE_TEXT),
    h('div', {
      className: 'tum-root',
      role: 'region',
      'aria-labelledby': 'tum-page-title',
      'aria-busy': refreshing ? 'true' : undefined,
    },
    h('div', { className: 'tum-scroll' },
      h('div', { className: 'tum-content' },
        h('header', { className: 'tum-heading' },
          h('div', { className: 'tum-headingMain' },
            h('button', {
              type: 'button',
              className: 'tum-back',
              onClick: () => layout.selectPanel(null),
            }, h(BackIcon), h('span', null, t('back'))),
            h('h1', { className: 'tum-pageTitle', id: 'tum-page-title' }, t('page.title')),
            h('p', { className: 'tum-subtitle' }, t('page.subtitle'))),
          h('div', { className: 'tum-headingActions' },
            h('label', { className: 'tum-providerPicker' },
              h('span', null, t('provider.label')),
              h('select', {
                className: 'tum-providerSelect',
                value: activeProvider,
                'aria-label': t('provider.selectAria'),
                onChange: event => setSelectedProvider(event.target.value),
              },
              h('option', { value: ALL_PROVIDERS }, t('provider.all')),
              ...providerOptions.map(provider => h('option', {
                key: provider === '' ? 'provider:unknown' : `provider:${provider}`,
                value: provider,
              }, provider === '' ? t('provider.unknown') : provider)))),
            h('button', {
              type: 'button',
              className: 'tum-refresh',
              disabled: refreshing,
              onClick: refreshEverything,
            },
            h(RefreshIcon, { className: refreshing ? 'tum-refreshGlyph tum-spin' : 'tum-refreshGlyph' }),
            h('span', null, refreshing ? t('refreshing') : t('refresh'))))),
        refreshError ? h('div', { className: 'tum-alert', role: 'alert' }, t('state.loadError')) : null,
        body))))
}

function TokenUsageEntry({ size, active }) {
  return h(UsageGlyph, { size, active })
}

/**
 * Install the launcher, its standalone page, locale dictionaries, and the
 * unload guard. Every registration is owned by this plugin's Cordis fiber.
 *
 * @param {any} ctx
 */
function apply(ctx) {
  const sessions = ctx.sessions
  const layout = ctx.layout
  const translate = ctx.locale.bind(LOCALE_NAMESPACE)
  const runtime = {
    sessions,
    layout,
    translate,
    subscribeLocale: listener => ctx.locale.subscribe(listener),
    getLocaleSnapshot: () => ctx.locale.getLocale(),
  }

  ctx.effect(() => ctx.locale.register(LOCALE_NAMESPACE, localeDictionaries), 'token usage: dictionaries')

  function Page(props) {
    return h(TokenUsagePage, { ...props, __tokenUsageRuntime: runtime })
  }

  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: LOCALE_NAMESPACE,
  }, Page))

  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 20,
    label: () => translate('nav.label'),
  }, TokenUsageEntry))

  ctx.effect(() => () => {
    try {
      if (layout.panelInfo.getSnapshot().activePanelId === PANEL_ID) layout.selectPanel(null)
    } catch {
      // The owner is already tearing its layout down; there is no page to leave.
    }
  }, 'token usage: leave only our selected panel')
}
    return { name, inject, apply };
  },
});
