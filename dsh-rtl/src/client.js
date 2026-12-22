/**
 * dsh-rtl — Persian readability for the Harness Web GUI (browser half).
 *
 * The Harness UI ships a Latin-first font stack and a left-to-right base
 * direction. Both are fine for English, but a Persian conversation then reads
 * with the wrong glyph shapes and with every paragraph's punctuation, numbers
 * and mixed-Latin runs ordered as if the line started on the left.
 *
 * This plugin fixes the two presentation problems and nothing else:
 *
 * 1. Font — the whole app uses **Vazirmatn** (SIL OFL 1.1), bundled with the
 *    plugin so it works offline and needs no OS install. Vazirmatn is designed
 *    for Persian *and* has a well-matched Latin cut, so English UI text, mixed
 *    Persian/English sentences and code-adjacent prose keep their weight and
 *    rhythm. The font is applied by overriding the app's own text-font tokens
 *    (`--dsh-font-family-text-default`, `--dsh-font-family-code-default`), so
 *    every component that uses `--dsw-font-family`, the markdown tokens, the
 *    composer and the settings pages pick it up together. A user font family
 *    chosen in Settings still wins, by design.
 *
 * 2. Bidi — each text block gets an explicit direction chosen from its
 *    *dominant script*, not from its first character. A block whose letters are
 *    mostly Persian/Arabic/Hebrew (`rtl * 2 >= ltr`, ignoring code) gets
 *    `dir="rtl"`; a block whose letters are mostly Latin gets `dir="ltr"`.
 *    This is what makes a Persian sentence that starts with an English word
 *    (the classic `unicode-bidi: plaintext` failure) still read right-to-left,
 *    while a pure English paragraph stays left-to-right. Code, terminal
 *    output, diffs and file paths are isolated back to LTR and never take part
 *    in the vote.
 *
 * There is deliberately **no layout mirroring**: the shell stays left-to-right,
 * matching the product, and nothing is stored or toggled.
 *
 * The module is plain browser JavaScript: `scripts/build-client.mjs` inlines
 * the bundled font files (base64 `@font-face` sources) and wraps this module
 * into the lazy-CJS bundle `lib/client.js` the Web boot loads. No React, no
 * JSX, no imports — the plugin injects one owned stylesheet and annotates text
 * blocks in place.
 */

/** Browser plugin name, used by module-graph diagnostics. */
export const name = 'rtl'

/**
 * Required client services. None: the plugin only touches `document`, which
 * every shell provides.
 */
export const inject = []

/** Id and marker of the owned `<style>` element; also the cleanup keys. */
const STYLE_ID = 'dsh-rtl-style'
const STYLE_MARKER = 'data-dsh-rtl'

/** Marker recording that this plugin owns an element's `dir` attribute. */
const DIR_MARKER = 'data-dsh-dir'

/**
 * Elements that become an explicit bidi block. Paragraphs, list items, quotes,
 * headings, table cells and the app's message containers are the text blocks a
 * conversation is made of; `ol`/`ul` are included so the list gutter can
 * mirror with its items.
 */
const BLOCK_SELECTOR = [
  'p', 'li', 'dt', 'dd', 'blockquote', 'figcaption',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'th', 'td',
  'ol', 'ul',
  '[data-message-bubble]', '[data-text-interaction-source]', '[data-submission-echo]',
].join(', ')

/**
 * Subtrees that are code-shaped or whose direction the app already owns.
 * Their text is never annotated, never voted on and never counted.
 */
const CODE_SELECTOR = [
  'pre', 'code', 'kbd', 'samp', '.md-code-block', '.shiki',
  '[data-code-block-content]', '[data-read]', '[data-diff]', '[data-search]',
  '[data-terminal]', '[data-command-text]', '[data-code-preview]', '.xterm',
].join(', ')

/** Ancestors that suppress annotation even for a block-shaped descendant. */
const SKIP_ANCESTOR = `${CODE_SELECTOR}, [data-lexical-editor], [contenteditable="true"], [data-composer-input]`

/** Strong right-to-left letters: Hebrew, Arabic, Syriac, Thaana, NKo, … */
const RTL_STRONG = /[\u0590-\u05FF\u0600-\u06FF\u0700-\u074F\u0750-\u077F\u0780-\u07BF\u07C0-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/gu

/** Strong left-to-right letters: Latin, Greek, Cyrillic. */
const LTR_STRONG = /[A-Za-z\u00C0-\u024F\u0370-\u052F]/gu

/** Count the strong characters a regular expression matches. */
function countStrong(text, pattern) {
  const matches = text.match(pattern)
  return matches === null ? 0 : matches.length
}

/**
 * Decide a block's direction from its dominant script.
 *
 * Code escapes are removed first, so a Persian sentence whose only Latin text
 * is an inline command or an identifier still votes Persian. The remaining
 * strong letters are counted; a block is RTL when at least half as many
 * Persian/Arabic letters as Latin ones appear, which keeps Persian sentences
 * with many English terms right-to-left while leaving English-only paragraphs
 * left-to-right.
 *
 * @param text - the block's text with code escapes removed.
 * @returns 'rtl', 'ltr', or null when the text has no strong letters at all.
 */
function directionOf(text) {
  const rtl = countStrong(text, RTL_STRONG)
  const ltr = countStrong(text, LTR_STRONG)
  if (rtl === 0 && ltr === 0) return null
  if (rtl === 0) return 'ltr'
  return rtl * 2 >= ltr ? 'rtl' : 'ltr'
}

/**
 * The block's text without the content of code-shaped descendants.
 * @param element - the candidate block.
 * @returns the text that participates in the direction vote.
 */
function textOutsideCode(element) {
  let text = typeof element.textContent === 'string' ? element.textContent : ''
  if (typeof element.querySelectorAll !== 'function' || text === '') return text
  for (const code of element.querySelectorAll(CODE_SELECTOR)) {
    const chunk = typeof code.textContent === 'string' ? code.textContent : ''
    if (chunk !== '') text = text.split(chunk).join(' ')
  }
  return text
}

/**
 * Give one block an explicit direction when its dominant script decides one.
 * @param element - a candidate block discovered in the document.
 */
function annotateBlock(element) {
  if (element === null || typeof element.getAttribute !== 'function') return
  if (typeof element.closest === 'function' && element.closest(SKIP_ANCESTOR) !== null) return
  const direction = directionOf(textOutsideCode(element))
  if (direction === null) return
  if (element.getAttribute('dir') === direction) return
  element.setAttribute(DIR_MARKER, '')
  element.setAttribute('dir', direction)
}

/**
 * Track text blocks as the conversation mounts, streams and unmounts, and keep
 * their direction in sync with the text they currently hold.
 * @param doc - the page document.
 * @param win - the page window providing `requestAnimationFrame` and
 *   `MutationObserver`; both are optional (a bare shell still gets one scan).
 * @returns the annotator runtime: `start(body)` and `dispose()`.
 */
function createAnnotator(doc, win) {
  const dirty = new Set()
  let frame = 0
  let observer = null
  let disposed = false

  /** Queue every block-shaped element in a subtree (and the subtree itself). */
  const collect = (root) => {
    if (root === null || typeof root !== 'object') return
    if (typeof root.matches === 'function' && root.matches(BLOCK_SELECTOR)) dirty.add(root)
    if (typeof root.querySelectorAll !== 'function') return
    for (const element of root.querySelectorAll(BLOCK_SELECTOR)) dirty.add(element)
  }

  /** Annotate everything queued so far. */
  const flush = () => {
    frame = 0
    if (disposed) return
    for (const element of dirty) annotateBlock(element)
    dirty.clear()
  }

  /** Coalesce mutations into one annotation pass per animation frame. */
  const schedule = () => {
    if (disposed || frame !== 0) return
    if (typeof win?.requestAnimationFrame !== 'function') {
      flush()
      return
    }
    frame = win.requestAnimationFrame(flush)
  }

  /**
   * Streaming appendices and character updates both land here: a changed
   * subtree re-votes the closest block, a new element is scanned once.
   */
  const onMutations = (records) => {
    if (disposed) return
    for (const record of records) {
      if (record.type === 'characterData') {
        const parent = record.target?.parentElement ?? null
        if (parent !== null && typeof parent.closest === 'function') {
          const block = parent.closest(BLOCK_SELECTOR)
          if (block !== null) dirty.add(block)
        }
        continue
      }
      // A text-node replacement (`element.textContent = …`) arrives as a
      // childList record whose target is the block itself, not as
      // characterData, so the changed parent participates too.
      collect(record.target)
      for (const added of record.addedNodes ?? []) collect(added)
    }
    schedule()
  }

  return {
    /**
     * Annotate the existing page and start following it.
     * @param body - the observer root (usually `document.body`).
     */
    start(body) {
      collect(body)
      flush()
      if (typeof win?.MutationObserver === 'function' && body !== null) {
        observer = new win.MutationObserver(onMutations)
        observer.observe(body, { childList: true, subtree: true, characterData: true })
      }
    },
    /** Stop observing and remove every direction this plugin wrote. */
    dispose() {
      if (disposed) return
      disposed = true
      if (observer !== null) observer.disconnect()
      observer = null
      if (frame !== 0 && typeof win?.cancelAnimationFrame === 'function') {
        win.cancelAnimationFrame(frame)
      }
      frame = 0
      dirty.clear()
      for (const element of doc.querySelectorAll(`[${DIR_MARKER}]`)) {
        element.removeAttribute(DIR_MARKER)
        element.removeAttribute('dir')
      }
    },
  }
}

/**
 * Font layer. The build replaces each `data:` placeholder below with the
 * bundled WOFF2 file as a base64 data URI; each face keeps the original
 * subset's `unicode-range`, so the browser downloads/decodes only the subset a
 * page actually needs.
 *
 * The token override is written on `html:root` so it outranks the theme
 * package's own `:root` declaration regardless of stylesheet order.
 */
const FONT_CSS = `
/* ---------- Vazirmatn (SIL Open Font License 1.1) ---------- */
@font-face {
  font-family: 'Vazirmatn';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url("__DSH_RTL_FONT_ARABIC__") format('woff2');
  unicode-range: U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF,
    U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC,
    U+102E0-102FB, U+10E60-10E7E, U+10EC2-10EC4, U+10EFC-10EFF, U+1EE00-1EE03, U+1EE05-1EE1F,
    U+1EE21-1EE22, U+1EE24, U+1EE27, U+1EE29-1EE32, U+1EE34-1EE37, U+1EE39, U+1EE3B, U+1EE42,
    U+1EE47, U+1EE49, U+1EE4B, U+1EE4D-1EE4F, U+1EE51-1EE52, U+1EE54, U+1EE57, U+1EE59,
    U+1EE5B, U+1EE5D, U+1EE5F, U+1EE61-1EE62, U+1EE64, U+1EE67-1EE6A, U+1EE6C-1EE72,
    U+1EE74-1EE77, U+1EE79-1EE7C, U+1EE7E, U+1EE80-1EE89, U+1EE8B-1EE9B, U+1EEA1-1EEA3,
    U+1EEA5-1EEA9, U+1EEAB-1EEBB, U+1EEF0-1EEF1;
}
@font-face {
  font-family: 'Vazirmatn';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url("__DSH_RTL_FONT_LATIN_EXT__") format('woff2');
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308,
    U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113,
    U+2C60-2C7F, U+A720-A7FF;
}
@font-face {
  font-family: 'Vazirmatn';
  font-style: normal;
  font-display: swap;
  font-weight: 100 900;
  src: url("__DSH_RTL_FONT_LATIN__") format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304,
    U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}

/* ---------- app-wide text tokens ----------
   Vazirmatn leads the product's own stack; a font family chosen in
   Settings' font rows still wins because it is written to
   --dsh-font-family-text on <body>. The code stack keeps its monospace
   families and only falls back to Vazirmatn for Persian glyphs. */
html:root {
  --dsh-font-family-text-default: 'Vazirmatn', -apple-system, BlinkMacSystemFont, 'Segoe UI',
    'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Helvetica Neue', Helvetica, Arial,
    sans-serif;
  --dsh-font-family-code-default: 'SF Mono', 'JetBrains Mono', 'Fira Code', Consolas,
    'Liberation Mono', Menlo, Courier, 'Vazirmatn', 'PingFang SC', 'Microsoft YaHei';
}
`

/**
 * Bidi layer. Text blocks carry an explicit `dir` written by the annotator, so
 * this sheet only has to fix the decorations that assume a left-to-right list
 * or quote, and to keep code-shaped surfaces unaffected.
 */
const BIDI_CSS = `
/* ---------- RTL lists: mirror the gutter so markers sit on the right ---------- */
html :is(ol, ul)[dir="rtl"] {
  padding-left: 0;
  padding-right: 18px;
}
html :is(ol, ul)[dir="rtl"] :is(ol, ul)[dir="rtl"] {
  padding-left: 0;
  padding-right: 18px;
}

/* ---------- RTL quotes: rule on the right, gutter mirrored ---------- */
html blockquote[dir="rtl"] {
  border-left: 0;
  border-right: 2px solid var(--dsw-alias-label-caption, currentColor);
  padding-left: 0;
  padding-right: 14px;
}

/* ---------- composer ----------
   Lexical already writes dir="auto" on its paragraphs; keeping the
   content-based rule here covers placeholders and future editor builds. */
[data-composer-input] {
  text-align: start;
}
[data-composer-input] :where(p, div),
[data-lexical-editor] :where(p, div) {
  unicode-bidi: plaintext;
}
[data-composer-placeholder] {
  unicode-bidi: plaintext;
  text-align: start;
}
/* File, reference and command chips are Latin path text. */
:is([data-composer-chip], [data-composer-text-ref], [data-composer-command]) {
  direction: ltr;
  unicode-bidi: isolate;
}

/* ---------- code-shaped surfaces stay LTR ---------- */
:is(
  .md-code-block, .shiki, [data-code-block-content], [data-read], [data-diff], [data-search],
  [data-terminal], [data-command-text], [data-code-preview], .xterm, pre, code, kbd, samp
) {
  direction: ltr;
  unicode-bidi: isolate;
}
:is(
  .md-code-block, [data-read], [data-diff], [data-search], [data-terminal], [data-code-preview],
  .xterm
) {
  text-align: left;
}
[data-tool] :is(
  pre, code, [data-code-block-content], [data-terminal], [data-diff], [data-read], [data-search]
) {
  direction: ltr;
  unicode-bidi: isolate;
  text-align: left;
}
`

/** The single stylesheet this plugin owns: font faces, tokens, bidi rules. */
const STYLE_TEXT = FONT_CSS + BIDI_CSS

/**
 * Build the owned style element, replacing any stale copy left by an earlier
 * activation of the same plugin.
 * @param doc - the page document.
 * @returns the created element, already inserted when the document has a head.
 */
function mountStyle(doc) {
  for (const stale of doc.querySelectorAll(`[${STYLE_MARKER}]`)) stale.remove()
  const style = doc.createElement('style')
  style.id = STYLE_ID
  style.setAttribute(STYLE_MARKER, '')
  style.textContent = STYLE_TEXT
  const host = doc.head ?? doc.documentElement
  if (host !== null) host.appendChild(style)
  return style
}

/**
 * Cordis entry point for the browser half.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx) {
  const doc = globalThis.document
  if (!doc || !doc.documentElement) return
  const win = globalThis.window ?? globalThis
  ctx.effect(() => {
    const style = mountStyle(doc)
    const annotator = createAnnotator(doc, win)
    annotator.start(doc.body ?? doc.documentElement)
    return () => {
      annotator.dispose()
      style.remove()
    }
  }, 'rtl: Vazirmatn font and bidi direction layer')
}
