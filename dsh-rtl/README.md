# @local/dsh-rtl

![Illustrative preview of mixed Persian and English text rendered in the DSH Web GUI with the Vazirmatn font](docs/readme-preview.png)

Persian readability for the DeepSeek Harness Web GUI: the app's text font
becomes **Vazirmatn** (good Persian and a well-matched Latin cut), and mixed
Persian/English content keeps its correct per-paragraph direction. The layout
stays left-to-right — nothing is mirrored.

A browser (client) plugin: the host half is an empty body, the browser half owns
one stylesheet and a small direction annotator. It registers no tools, routes
or model input.

## What it changes

### 1. App-wide font

- The whole UI uses **Vazirmatn**, bundled inside the plugin as three WOFF2
  subsets (Arabic, Latin, Latin-ext) embedded at build time as `data:` URIs — no
  network fetch and no Windows font installation.
- It is applied through the app's own font tokens, not by forcing a family on
  components:
  - `--dsh-font-family-text-default` becomes `'Vazirmatn', <the product's own
    fallbacks…>` on `html:root`, which feeds `--dsw-font-family`, every
    `--dsw-font-markdown-*` token, the Lexical composer, settings and the
    terminal-adjacent UI together.
  - `--dsh-font-family-code-default` keeps its monospace families and puts
    `'Vazirmatn'` in front of the CJK fallbacks, so a Persian word inside a code
    block still gets Persian glyphs while Latin code stays monospaced.
- A font family explicitly chosen in **Settings → General → font rows** still
  wins (the app writes that to `--dsh-font-family-text` on `<body>`), by design.

### 2. Bidi for mixed text

- **Direction is decided by the dominant script, not the first character.**
  `unicode-bidi: plaintext` (the obvious CSS answer) picks a paragraph's
  direction from its first strong letter, so a right-to-left sentence that
  starts with an English word flips the whole paragraph to LTR and looks
  broken. Instead, the plugin's runtime counts the strong letters of each text
  block and writes an explicit `dir`:
  - mostly Persian/Arabic/Hebrew letters → `dir="rtl"`,
  - mostly Latin/Greek/Cyrillic letters → `dir="ltr"`,
  - no strong letters (numbers, punctuation) → left untouched.
  Inline code, code blocks, file paths, URLs and command tokens **do not take
  part in the vote**, so a Persian sentence whose only Latin text is
  `npm install @fontsource-variable/vazirmatn` still counts as Persian.
- The vote runs on the page's current DOM, then follows the conversation: a
  `MutationObserver` re-votes a block when its text changes (streaming answers)
  and annotates blocks added later, coalesced to one pass per animation frame.
- Blocks annotated: `p`, `li`, `ol`/`ul`, `dt/dd`, `blockquote`, `figcaption`,
  headings, table cells, the app's user-message bubble and submission echoes.
  Lists and quotes get mirrored structural CSS (gutter/marker on the right,
  quote rule on the right).
- Code, terminal output, diff/search/read views, `.md-code-block`, `pre`,
  `code`, `kbd`, `samp` and file/command chips are isolated back to
  `direction: ltr; unicode-bidi: isolate` and are never annotated.
- The Lexical composer is left to the editor: it already writes `dir="auto"`
  per paragraph, and the plugin only keeps the placeholder/paragraph fallback.
- No layout rule, no `dir` on `<html>`, no toggle button, no stored preference.
  An English-only paragraph inside a Persian answer stays left-to-right; a
  Persian paragraph stays right-to-left, wherever its English words sit.

## Why Vazirmatn

[Vazirmatn](https://github.com/rastikerdar/vazirmatn) (successor of Vazir) is a
variable Persian/Latin sans designed for screen UI. Its Latin is metrically
close to the system UI fonts, so English labels, numbers and code-adjacent text
do not jump in weight or width. It is licensed under the **SIL Open Font
License 1.1**; the license ships as [`fonts/OFL.txt`](fonts/OFL.txt).

Want another family (e.g. IranYekan)? Replace the WOFF2 files in `fonts/`, point
`FONT_FILES` in `scripts/build-client.mjs` at them, adjust the `@font-face`
family name in `src/client.js`, and rebuild. Or leave the bundled font in place
and set your installed family in Settings, which overrides the plugin.

## Install

The package is a local DSH bundle (`dsh.bundle.patch` + `dsh.client`):

- in the Web GUI: **Plugins → Install** with this directory as the spec, or
- with the agent tool:
  `plugin_manager { action: "install_bundle", target: "<absolute path to this directory>" }`, or
- on the CLI for a non-desktop profile:
  `dsh plugin --profile <profile> add link:<absolute path to this directory>`.

The bundle is enabled by default after installation and, on a live profile with
HMR, applies without restarting DSH. Its Loader row is inserted by
`cordis.patch.yml`:

```yaml
- insert:
    - id: dsh-rtl
      name: '@local/dsh-rtl'
```

Turn it off again from the same Plugins page: the owned stylesheet is removed
and the app returns to its built-in font. Removing the bundle unlinks the
directory.

## Develop

```
src/client.js            readable browser half (font faces + token overrides + direction annotator)
scripts/build-client.mjs inlines the fonts and emits the lazy-CJS browser bundle
lib/client.js            shipped artifact (generated; do not edit)
fonts/                   Vazirmatn WOFF2 subsets + OFL license
test/client.test.mjs     17 tests over the generated bundle and a DOM shim
index.js                 host half (empty apply)
cordis.patch.yml         bundle patch that inserts the Loader row
locale/{en,fa}.json      plugin title/description for the Plugins UI
```

Build and test with the harness's bundled Node:

```sh
node scripts/build-client.mjs   # inlines fonts/, writes lib/client.js
node test/client.test.mjs
```

The bundle format is the harness client-module contract: the script registers a
factory (`window.__ModuleLoader__.load({ id, factory })`), executing it has no
side effects, and materializing the module returns `apply`, `inject` and
`name`. The stylesheet and the observer are owned by the plugin effect and
released on dispose.

## Notes

- The font is inlined rather than served from a URL because a client plugin's
  script can arrive over the Host's `/plugins` route (web profile) **or** through
  a shell-owned bundle carrier (desktop app); a `data:` source works in both.
  The resulting `lib/client.js` is ~150 KiB, loaded once at boot.
- `font-display: swap` plus the unicode-range split keep first paint fast: the
  UI renders with the fallback stack until Vazirmatn is decoded.
- The direction annotator is conservative: only blocks with a clear letter
  majority are touched, and only with `dir` + a `data-dsh-dir` marker. Disabling
  the plugin removes the stylesheet, the marker attributes and every `dir` it
  wrote, and disconnects the observer — the app returns to its built-in font and
  direction handling exactly.
- A single `dir` per block is the practical ceiling of DOM-level bidi: a block
  that is intentionally half English and half Persian follows its majority,
  while the Unicode bidi algorithm still orders the runs inside it correctly.
