# QA free models

Starts every QA-preset Session on a free OpenRouter model.

## What it does

A DSH preset declares a persona, tools and skills, but not a model. The model
is a per-Session choice (`agent.model`), and a Session that never chooses gets
the one process-wide default from `agent-default-model`. So "QA mode should run
on free OpenRouter models" cannot be said in the preset itself.

This Host plugin adds that rule for one preset:

1. An Agent is created, or a Session commits the preset before its first turn.
2. The plugin reads the preset the Agent composes under. Only `presetId`
   (default `qa`) continues.
3. It reads the Session's recorded model choice. A Session that already
   recorded one — a resumed Session, or one where the user picked a model — is
   left alone.
4. It walks the configured candidate ids in order and asks the provider catalog
   which of them exists. The first match is selected through
   `agent.model.select()`, which is an ordinary `model/selection` Session event:
   durable, shown in the composer's model seat, and still switchable with
   `/model`.

If the catalog was read successfully and holds none of the candidates, nothing
is selected and the Session keeps its default. A model that is not there would
only fail on the first request, which is worse than an expensive-but-working
default.

Subagent Sessions created inside a QA Session compose the same preset, so they
also start on the free model.

## Configuration

| Field | Default | Meaning |
|---|---|---|
| `presetId` | `qa` | Preset whose Sessions get the free model |
| `provider` | `openrouter` | Provider route to select from |
| `models` | `google/gemma-4-26b-a4b-it:free` | Candidates, first available wins |
| `reasoningEffort` | unset | Effort id to record; unset leaves the adapter default (Auto) |
| `enabled` | `true` | `false` makes the plugin a no-op |
| `log` | `true` | One Host-log line per decision, prefixed `[qa-free-model]` |

The default is a single candidate, `google/gemma-4-26b-a4b-it:free`: it reads
images, so QA can actually review the screenshots it takes, with a 262k-token
context and a 32k output budget. One candidate keeps the behavior predictable — a
missing catalog entry leaves the Session default instead of silently landing on a
different model. Listing more ids declares ordered fallbacks.

Free endpoints come from a shared upstream pool, so `429` (rate-limited) and `504`
(the gateway gave up) are provider-side, not plugin-side: retry, use your own
provider key in OpenRouter, or pick another free id.

Those routes must exist in the profile's OpenRouter catalog (the
`llm-pi-ai` row's `providers.openrouter.models` list) and `OPENROUTER_API_KEY`
must resolve, otherwise the plugin finds no match and leaves the default.

## Requirements

- A profile whose `llm-pi-ai` row declares the `openrouter` provider with these
  model ids, and an OpenRouter key in the profile credentials.
- A preset with id `qa` (the `@local/dsh-qa-preset` bundle in this workspace).

## Limits

- The plugin acts at Agent creation and preset commit only. Picking a model by
  hand later is never overridden, and nothing re-applies on every turn.
- It does not restrict the model picker: a QA Session can still be switched to
  any other model, including a paid one.
- It offers no per-Session settings surface; change the bundle's row config and
  recompose the row.
