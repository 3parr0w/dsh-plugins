# Tool access gate

![Illustrative preview of the tool access popover with MCP servers and optional tool groups](docs/readme-preview.png)

MCP clients and optional DSH plugins register their tools globally, so the full JSON schema of every tool is normally sent with every model request. This plugin keeps optional tool definitions out of each session by default.

## Use

- A new session starts with optional tools **off**.
- Click the compact **Tools off** control immediately before the model selector in the composer. It opens a floating popover above the composer without moving the chat or composer layout. Press Escape, click outside it, or use its close button to dismiss it.
- The popover has two sections:
  - **MCP servers:** global servers such as `gitlab`, plus MCP clients mounted inside the session's Agent preset. For example, QA sessions show the preset's `playwright` server alongside global servers.
  - **Tool groups:** the optional plugin groups `jira`, `figma`, `cua` (Computer use), and `web`.
- Switch an item on to include its tool definitions in later requests in that session. Switch it off to remove them again at the next model step.
- When the agent needs an item that is off, it can call the small always-present `tool_access` tool. It asks through DSH's normal approval card. Approval enables that item for the session; denial leaves tools unchanged.
- The agent-facing `tool_access` tool has two actions: `list` shows servers, groups, state, and whether items are enabled; `request` accepts `servers` and/or `groups` plus a reason.

The selection is saved per session under `$DSH_HOME/mcp-access-gate/state.json` (or the optional `stateFile` config value). It is applied with the tool registry's per-agent restriction and an execution guard, so tools stay hidden from model schemas and cannot be called while their item is off. The four optional groups account for 10 tool definitions in the installed profile: Jira 5, Figma 2, Computer use 1, Web 2.

## Scope and limitations

- Managed MCP tools are `mcp__<server>__*` and the shared MCP resource tools. Managed optional groups are `jira_*`, `figma_*`, `cua_*`/`computer_use`, and `web_*`. Core work tools (file operations, shell, todo, subagents, jobs, scheduling, etc.) are untouched.
- Session scope, not workspace scope: a new or forked session starts off. Subagents have their own session and also start off.
- MCP servers still connect and discover tools in the background; this plugin controls what is exposed to the model, not server startup. Configure servers under DSH's normal MCP settings.
- A globally managed MCP server must be enabled and available in DSH MCP settings before it can be switched on here. If such a server fails or is disabled, its switch is unavailable or the state is shown as failed. Preset-mounted servers appear only in sessions using that preset.
- `tool_access` approval is user-only and fails closed when approval prompts are unavailable or approval policy is `never` (the manual Tools control still works). Approval enables the item for the session until it is switched off, not for a single tool call.
- Approved MCP resource tools accept only a server enabled for that session. MCP server instruction sections for off servers are also hidden from that session's prompt.
- The `tool_access` helper itself remains visible in every request; without it the model could not ask for a hidden tool when it is needed.
- Turning the plugin off removes its restrictions and restores DSH's normal tool behavior.

## Development

```text
node scripts/build-client.mjs
node test/plugin.test.mjs
```

The Host half uses only Node built-ins and public DSH services; the client is plain browser JavaScript using the page's React, document portal, and theme tokens.
