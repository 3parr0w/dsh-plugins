# DSH Plugins for DeepSeek Harness

DSH Plugins is a collection of plugins for DeepSeek Harness (DSH). It adds Persian/RTL support, DeepSeek off-peak pricing information, MCP tool access controls, free OpenRouter models for QA sessions, and token usage tracking to the DSH Web GUI.

## Included plugins

| Preview | Plugin | What it does |
| --- | --- | --- |
| <a href="dsh-rtl/"><img src="dsh-rtl/docs/readme-preview.png" width="220" alt="dsh-rtl preview: mixed Persian and English text in the DSH Web GUI"></a> | [`dsh-rtl`](dsh-rtl/) | Persian and RTL support for the DSH Web GUI: bundled Vazirmatn font and dominant-script direction for mixed Persian/English text. |
| <a href="dsh-discount-badge/"><img src="dsh-discount-badge/docs/readme-preview.png" width="220" alt="dsh-discount-badge preview: active and peak-hour states"></a> | [`dsh-discount-badge`](dsh-discount-badge/) | DeepSeek off-peak discount badge with a live countdown in the conversation header. |
| <a href="dsh-mcp-access-gate/"><img src="dsh-mcp-access-gate/docs/readme-preview.png" width="220" alt="dsh-mcp-access-gate preview: tool access switches"></a> | [`dsh-mcp-access-gate`](dsh-mcp-access-gate/) | MCP access gate with per-session switches for MCP servers and optional Jira, Figma, computer-use, and Web tool groups. |
| <a href="dsh-qa-free-model/"><img src="dsh-qa-free-model/docs/readme-preview.png" width="220" alt="dsh-qa-free-model preview: QA session with a free OpenRouter model"></a> | [`dsh-qa-free-model`](dsh-qa-free-model/) | Starts QA-preset sessions on a free OpenRouter model and keeps the choice visible and switchable. |
| <a href="dsh-token-usage/"><img src="dsh-token-usage/docs/readme-preview.png" width="220" alt="dsh-token-usage preview: token usage page"></a> | [`dsh-token-usage`](dsh-token-usage/) | Token usage by model: a standalone page with recorded input, output, cache, and total tokens by session and provider. |

## Installation

Each plugin is a self-contained DSH bundle. In the DSH Web GUI, open **Plugins -> Install** and enter the absolute path of the plugin directory. Or link it from the CLI:

```sh
dsh plugin --profile <profile> add link:<absolute-path-to-plugin>
```

See each plugin's README for requirements, configuration, and usage.

## Development

Each plugin has its own test suite. Run `npm test` in a plugin directory, and `npm run build` in the browser plugins. See the plugin READMEs for details.
