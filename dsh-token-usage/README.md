# Token usage by model

![Illustrative preview of the Token usage page with provider totals and per-session model rows](docs/readme-preview.png)

Adds a **Token usage** entry to the left sidebar and a standalone main-area page that shows actual recorded token consumption for every session in this DSH profile.

## What the page shows

- Every Session known to the Client session catalog, including catalogued subagent rows. **Running Sessions come first**, then each group is ordered by DSH's Session-list recency timestamp (`updatedAt`), newest first. Equal ranks keep the catalog's order. This flat sort deliberately overrides the catalog's lineage adjacency, which could otherwise keep recent or running subagents below older parents.
- A **Provider** selector built from the providers that actually have recorded usage in the loaded projections. The default **All providers** view combines providers; choosing one filters the daily totals, summary cards, session model rows, and subagent-inclusive session totals. A recorded usage sample without a provider is available as **Unknown provider**.
- Today, yesterday, and the same Tehran calendar day seven days ago are summed separately from the Host projection's day buckets. Missing or not-yet-loaded projections are left out of the totals and reported as partial.
- Inside each Session, one row for each provider/model route that recorded usage.
- For every model: uncached input, output, cache read, cache write, and their total in tokens.
- A summary across the loaded Sessions for Sessions, distinct models, input, output, and cache traffic. While a row is loading or unavailable, a note makes clear that the totals cover only loaded Sessions.
- A **Back to conversation** control in the page header. The sidebar entry stays selected in sync with the host layout because both use the same panel id.

The page is generated from the live Session list, so its content does not depend on the selected conversation. A **Refresh** button re-reads the Host list and retries rows that failed to load.

## Where the numbers come from

The Host half registers one pure Session projection. DSH's own projection registry folds committed Session events and delivers the result through the ordinary Session list and live control stream. The Client has no event-log fold, polling timer, extra database, or network request of its own.

The fold follows the accounting semantics of DSH's built-in `tokenUsage` unit:

- The unit reads provider-reported usage from settled `assistant/attempt` and `assistant/message` events. An explicit `assistant/message.usage` wins over the last embedded stream usage sample.
- A later sample for the same turn/step attempt replaces its earlier streaming sample. A retry starts a new billed attempt, so a failed attempt with recorded usage and the retry with recorded usage are both included.
- `Input` is uncached input (`inputTokens`). Cache reads and cache writes are shown separately. Missing optional cache buckets contribute zero, matching the built-in unit; `total` is the sum of the four buckets.
- Model attribution comes from the request header's provider/model route, refreshed by `request/context` and by a settled message's own provider/model source. If a recorded usage sample has no route in the log, it is retained in an **Unknown model** row instead of being dropped.
- Only recorded usage counts. Nothing is estimated from message text, pretokenized, or read from outside DSH.

The state is a projection checkpoint in DSH's existing cache, not plugin-owned storage. Unloading the plugin removes the projection, both UI registrations, and the locale dictionaries. It returns to the Conversation only when this plugin's page is the selected panel; another selected panel is never changed.

## Behavior with cold Sessions

A Session list row only carries a projection value when DSH's existing cache has a checkpoint for it. For a missing value, the page asks the Session Controller's existing read-only `refreshProjections` face to compute the projection for that Session. Once present, it lives in the Controller's in-memory projection store and updates from the live control stream as new usage is recorded. Opening this page does not resume an Agent or write a Session event.

## Development

The package is dependency-free. The browser entry is built from `src/client.js` into the module-loader format:

```sh
npm run build
npm test
npm run check
```

Runtime layout:

- `index.js`: Host registration of the projection unit.
- `src/usage.js`, `src/projection.js`: pure fold, schema validators, and projection definition.
- `lib/client.js`: built browser entry registering the sidebar launcher and main page.
- `locale/*.json`, `icon.svg`: Plugin Manager metadata and artwork.
