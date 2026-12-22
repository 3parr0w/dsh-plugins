# dsh-qa-free-model

![Illustrative preview of a new QA session with the free Google Gemma OpenRouter model selected](docs/readme-preview.png)

A Host-only DSH bundle that starts every **QA** preset Session on a free
OpenRouter model, and leaves every other Session alone.

Quick start — install it, then check a new QA Session:

1. **Installed on this machine already.** The profile `desktop` carries the row in
   `~/.dsh/profiles/desktop/cordis.patch.yml` and links this package at
   `~/.dsh/profiles/desktop/node_modules/@local/dsh-qa-free-model`. Editing
   `cordis.patch.yml` recomposes the Host live, so a config change needs no restart.
2. Start a new Session on the **QA** preset and look at the composer's model
    seat: it should name `Google: Gemma 4 26B A4B (free)` before you send anything.
3. The Session log then holds `model/selection` with
    `openrouter/google/gemma-4-26b-a4b-it:free`, and the first `request/header` of the
   turn names it too.

## Why a plugin

A preset declares a persona, tools and skills, not a model. The model is a
per-Session choice, and a Session that never chooses falls back to the single
process-wide default from `agent-default-model`. Nothing in the preset
declaration can name a route, so "QA runs on free OpenRouter models" is a rule
about Session creation, which is what this Host plugin implements: on
`agent/created` (and on an early preset commit) it selects the first configured
free model the OpenRouter catalog actually advertises.

## Configuration

The row is `qa-free-model` in `cordis.patch.yml`:

```yaml
- id: qa-free-model
  name: '@local/dsh-qa-free-model'
  config:
    presetId: qa
    provider: openrouter
    models:
      - 'google/gemma-4-26b-a4b-it:free'
    log: true
```

| Field | Default | Meaning |
|---|---|---|
| `presetId` | `qa` | Preset whose Sessions get the free model |
| `provider` | `openrouter` | Provider route to select from |
| `models` | `google/gemma-4-26b-a4b-it:free` | Candidates, first available wins |
| `reasoningEffort` | unset | Effort id to record; unset = adapter Auto |
| `enabled` | `true` | `false` disables the plugin |
| `log` | `true` | One Host-log line per decision |

The plugin ships one candidate — Google's Gemma 4 26B A4B (free): a 262k-token
context with image input, so a QA Session can actually read the screenshots it
takes, and a 32k output budget. A single candidate keeps the outcome predictable:
if the id leaves the OpenRouter catalog, QA Sessions keep their default instead of
silently moving to another model. Append more ids to declare ordered fallbacks;
put a paid id first and QA Sessions will start on it, which is allowed but no
longer free.

**Free endpoints are a shared pool.** `429` (rate-limited upstream) and `504`
(OpenRouter gave up waiting) come from the provider's free tier, not from this
plugin: the model answers once, refuses the next call. When that happens, retry,
route through your own provider key in OpenRouter, or pick another free id. The
paid twin `google/gemma-4-26b-a4b-it` has many more endpoints and costs about
$0.07 per million input tokens.

Other free ids in this profile's catalog: `nvidia/nemotron-3.5-super-vl:free`
(images, 1M context, 131k output), `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`
(images, 256k), and `nvidia/nemotron-3-ultra-550b-a55b:free` (text only, 1M).

## Behavior

- Selects only when the Session records **no** model choice yet. A resumed
  Session, or one where the user already picked a model, keeps it.
- Uses `agent.model.select()`, so the choice is a normal `model/selection`
  Session event: durable, visible in the model seat, still switchable with
  `/model`.
- Does nothing when the catalog was read successfully and holds none of the
  candidates — a Session on a working default beats a Session that fails on
  every request with an unavailable model.
- Subagent Sessions created inside a QA Session compose the same preset, so
  they start on the free model too.

## Requires

- The `llm-pi-ai` row's `openrouter` provider, with these model ids in its
  catalog, and a resolvable `OPENROUTER_API_KEY` in the profile credentials.
- The `qa` preset from `@local/dsh-qa-preset` (`../qa-preset` in this
  workspace).

## Files

| File | Role |
|---|---|
| `index.js` | Host plugin: preset filter, catalog probe, model selection |
| `cordis.patch.yml` | The row and its default config |
| `locale/en.json`, `locale/fa.json` | Plugin Manager / Settings text |
| `docs/DETAIL.md` | The bundle detail page |
| `test/plugin.test.mjs` | Decision rules against a fake Host composition (`npm test`) |

## How it is installed on this machine

Two pieces, both already in place:

| Piece | Path |
|---|---|
| The row | `~/.dsh/profiles/desktop/cordis.patch.yml`, `- insert: id: qa-free-model` |
| The package link | `~/.dsh/profiles/desktop/node_modules/@local/dsh-qa-free-model` → this directory |

Saving `cordis.patch.yml` recomposes the Host, so editing the row's config takes
effect without a restart. A change to `index.js` alone does not: touch the patch
file afterwards (any content change) to reload the module.

The bundle form is still intact: **Plugins → Add plugin → local directory** with
this directory installs it as a bundle through the Plugin Manager. Do that only
after deleting the `qa-free-model` insert from `cordis.patch.yml`, or the same
row id is declared twice.

To uninstall: remove the insert, then delete the junction.

## Verification

Checked on this machine on 2026-12-13:

- `test/plugin.test.mjs`: 8/8 decision-rule tests pass.
- The row mounts in the live Host (`cordis_inspect` `Config.listConfigs` lists
  `include:qa-free-model`), and the package resolves from the profile
  (`import('@local/dsh-qa-free-model')`).
- A child Agent on the target preset produced, in its Session log,
  `model/selection` `openrouter/nvidia/nemotron-3.5-super-vl:free`, and the turn's first
  `request/header` carried the same route — so the selection lands before the
  first request, not between steps — and the model answered (`assistant/message`
  committed), so the route works end to end.
