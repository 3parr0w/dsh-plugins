# Off-peak discount badge

![Illustrative preview of the off-peak discount badge in both its active and peak-hours states](docs/readme-preview.png)

A small pill in the conversation header that answers one question at a glance:
**is DeepSeek's 50% off-peak rate running right now, and how long is left?**

- **Green** — the off-peak rate applies. The pill reads `50% off · 18h 54m left`
  and counts down to the moment full price returns.
- **Grey** — a full-price block is running. The pill reads
  `Peak hours · 29m to 50% off`.
- Hovering the pill names the local clock time the current rate ends.
- The text follows the app's UI language when a translation exists and falls
  back to English otherwise.

## The rule it follows

DeepSeek prices tokens at half rate except during two weekday blocks: **Monday
to Friday, 01:00–04:00 and 06:00–10:00 UTC**. Weekends are off-peak all day.
See the published pricing page: <https://api-docs.deepseek.com/quick_start/pricing/>.

Everything is computed locally from your clock against that calendar: no
request, no account access, nothing stored.

## Limitations

- Chinese public holidays are off-peak for the whole day, but the holiday list
  changes every year, so the badge does not embed it: on a weekday holiday it
  reports peak hours even though DeepSeek charges half. That is why the grey
  label names the pricing window, not the bill.
- The countdown rounds up to the minute and re-arms just past each minute
  boundary; it does not repaint every second.
- The pill keeps its full width; a long session title truncates instead.

## Keeping the dates in sync

The two peak blocks are a placeholder for a policy DeepSeek can change (they
already replaced a single `16:30–00:30 UTC` window with the two blocks above).
The badge cannot read the schedule at runtime — the pricing page is another
origin with no CORS grant, and a badge must work offline — so the check is a
script:

```
npm run check-schedule
```

It reads the docs page's own Markdown twin
(`https://api-docs.deepseek.com/quick_start/pricing.md`) and verifies the three
claims this plugin encodes: the two peak blocks, off-peak being half of peak,
and weekends being off-peak. It exits `0` when nothing changed, `1` with the
exact difference and the edit/rebuild steps when it did, and `2` when the page
could not be read or was reworded.

Run it whenever you wonder, after a DeepSeek announcement, or on a schedule:
any recurring task that runs `node scripts/check-schedule.mjs` and reports a
non-zero exit is enough. The change history is published on the same site at
<https://api-docs.deepseek.com/updates/>.

## Where it appears

`conversation.header.leading` — the header seat before the session title, so it
is visible with or without an open session. Turning the plugin off removes the
badge and leaves no trace in the page.

## Files

- `src/schedule.js` — the pricing calendar as pure functions (unit tested).
- `src/client.js` — the React pill, stylesheet, and slot registration.
- `lib/client.js` — the built browser bundle the Harness loads.
- `scripts/build-client.mjs` — builds that bundle; run `npm run build`.
- `test/schedule.test.mjs` — `npm test`.
