/**
 * Unit tests for the built `lib/client.js` bundle.
 *
 * The bundle is the artifact the Web boot loads, so the tests execute that
 * artifact (not `src/client.js`) inside a minimal DOM shim and assert the
 * observable contract: registration shape, the single owned stylesheet, the
 * embedded Vazirmatn faces, the app font-token overrides, the dominant-script
 * direction annotator (including the right-to-left sentence that starts with
 * an English word case), streaming updates, exclusion of code and the composer,
 * idempotent mounting and clean disposal.
 *
 * Run: node test/client.test.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync, existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import vm from 'node:vm'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const bundlePath = join(packageRoot, 'lib', 'client.js')
const fontsDir = join(packageRoot, 'fonts')
const packageJson = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'))

const FONT_FILES = ['Vazirmatn-arabic.woff2', 'Vazirmatn-latin.woff2', 'Vazirmatn-latin-ext.woff2']

/* ------------------------------------------------------------------ *
 * A minimal DOM: enough surface for the stylesheet and the annotator.
 * ------------------------------------------------------------------ */

/**
 * Match one simple compound selector: an optional tag name, then any number of
 * `.class` and `[attr]` / `[attr="value"]` tokens. This covers every selector
 * the plugin hands to `matches` / `closest` / `querySelectorAll`.
 */
function matchesCompound(element, compound) {
  if (compound === '') return false
  let rest = compound
  const tag = /^[a-zA-Z][a-zA-Z0-9-]*/.exec(rest)
  if (tag !== null) {
    if (element.tag !== tag[0].toLowerCase()) return false
    rest = rest.slice(tag[0].length)
  }
  while (rest.length > 0) {
    const classToken = /^\.([A-Za-z_][A-Za-z0-9_-]*)/.exec(rest)
    if (classToken !== null) {
      const classes = element.className.split(/\s+/).filter(Boolean)
      if (!classes.includes(classToken[1])) return false
      rest = rest.slice(classToken[0].length)
      continue
    }
    const attrToken = /^\[([^\]=\s]+)(?:="([^"]*)")?\]/.exec(rest)
    if (attrToken !== null) {
      if (!element.hasAttribute(attrToken[1])) return false
      if (attrToken[2] !== undefined && element.getAttribute(attrToken[1]) !== attrToken[2]) return false
      rest = rest.slice(attrToken[0].length)
      continue
    }
    return false
  }
  return true
}

class FakeElement {
  constructor(tag) {
    this.tag = String(tag).toLowerCase()
    this.tagName = String(tag).toUpperCase()
    this.attributes = new Map()
    this.children = []
    this.parentNode = null
    this.ownText = ''
    this.id = ''
    this.className = ''
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value))
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null
  }

  hasAttribute(name) {
    return this.attributes.has(name)
  }

  removeAttribute(name) {
    this.attributes.delete(name)
  }

  appendChild(child) {
    if (child.parentNode !== null) child.remove()
    child.parentNode = this
    this.children.push(child)
    return child
  }

  remove() {
    if (this.parentNode === null) return
    const index = this.parentNode.children.indexOf(this)
    if (index >= 0) this.parentNode.children.splice(index, 1)
    this.parentNode = null
  }

  get textContent() {
    return this.ownText + this.children.map((child) => child.textContent).join('')
  }

  set textContent(value) {
    this.ownText = String(value)
    this.children = []
  }

  matches(selector) {
    return selector.split(',').some((part) => matchesCompound(this, part.trim()))
  }

  closest(selector) {
    let node = this
    while (node !== null && node !== undefined) {
      if (typeof node.matches === 'function' && node.matches(selector)) return node
      node = node.parentNode
    }
    return null
  }

  querySelectorAll(selector) {
    const out = []
    for (const child of this.walk()) {
      if (child.matches(selector)) out.push(child)
    }
    return out
  }

  *walk() {
    for (const child of this.children) {
      yield child
      yield* child.walk()
    }
  }
}

class FakeDocument {
  constructor() {
    this.documentElement = new FakeElement('html')
    this.head = new FakeElement('head')
    this.body = new FakeElement('body')
    this.documentElement.appendChild(this.head)
    this.documentElement.appendChild(this.body)
  }

  createElement(tag) {
    return new FakeElement(tag)
  }

  querySelectorAll(selector) {
    const out = []
    if (this.documentElement.matches(selector)) out.push(this.documentElement)
    for (const child of this.documentElement.walk()) {
      if (child.matches(selector)) out.push(child)
    }
    return out
  }
}

/** The page shell the bundle is executed against. */
function createPage() {
  const document = new FakeDocument()
  const observers = []
  const frames = new Map()
  let nextFrame = 1

  const window = {
    document,
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback
        this.disconnected = false
        this.observed = null
        observers.push(this)
      }

      observe(target) {
        this.observed = target
      }

      disconnect() {
        this.disconnected = true
      }
    },
    requestAnimationFrame(callback) {
      const id = nextFrame
      nextFrame += 1
      frames.set(id, callback)
      return id
    },
    cancelAnimationFrame(id) {
      frames.delete(id)
    },
  }
  window.window = window
  window.__ModuleLoader__ = {
    entries: [],
    load(entry) {
      this.entries.push(entry)
    },
  }

  return {
    document,
    window,
    observers,
    /** Deliver one mutation record batch to the plugin's observer. */
    mutate(records) {
      for (const observer of observers) {
        if (!observer.disconnected) observer.callback(records)
      }
    },
    /** Run pending animation-frame callbacks. */
    flushFrames() {
      const pending = [...frames.entries()]
      frames.clear()
      for (const [, callback] of pending) callback(0)
    },
  }
}

/**
 * Execute the shipped bundle against a page.
 * @param page - the page harness.
 * @returns the module exports the factory registered.
 */
function loadBundle(page) {
  const code = readFileSync(bundlePath, 'utf8')
  const sandbox = {
    window: page.window,
    document: page.document,
    console,
    Symbol,
    Object,
    Array,
    Map,
    Set,
    RegExp,
    String,
    Number,
    Boolean,
    Error,
    TypeError,
    Buffer,
  }
  const context = vm.createContext(sandbox)
  vm.runInContext(code, context, { filename: 'lib/client.js' })
  const entry = page.window.__ModuleLoader__.entries.at(-1)
  assert.equal(entry.id, packageJson.name, 'bundle registers the package name')
  assert.equal(typeof entry.factory, 'function', 'bundle registers a factory')
  const required = []
  const exports = entry.factory((request) => {
    required.push(request)
    throw new Error(`unexpected require(${request})`)
  })
  assert.deepEqual(required, [], 'the bundle has no module dependencies')
  return exports
}

/** Minimal Cordis-like client context. */
function createContext() {
  const cleanups = []
  return {
    cleanups,
    ctx: {
      effect(callback, label) {
        assert.equal(typeof label, 'string')
        cleanups.push(callback())
        return () => {}
      },
    },
  }
}

/** The owned style elements currently mounted on the page. */
function mountedStyles(document) {
  return document.querySelectorAll('[data-dsh-rtl]')
}

/** The text of the single owned stylesheet. */
function styleText(document) {
  const styles = mountedStyles(document)
  assert.equal(styles.length, 1, 'exactly one owned stylesheet is mounted')
  return styles[0].textContent
}

/** All embedded font data URIs of the stylesheet. */
function fontUris(css) {
  return [...css.matchAll(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/g)].map((match) => match[1])
}

/** Append a paragraph with the given text to the page body. */
function addParagraph(page, text) {
  const paragraph = page.document.createElement('p')
  paragraph.textContent = text
  page.document.body.appendChild(paragraph)
  return paragraph
}

/** Append a paragraph containing a code child, returning both elements. */
function addParagraphWithCode(page, text, codeText) {
  const paragraph = page.document.createElement('p')
  paragraph.ownText = text
  const code = page.document.createElement('code')
  code.textContent = codeText
  paragraph.appendChild(code)
  page.document.body.appendChild(paragraph)
  return { paragraph, code }
}

/* ------------------------------------------------------------------ *
 * Tests
 * ------------------------------------------------------------------ */

const tests = []
const test = (title, body) => tests.push({ title, body })

const RTL_SAMPLE =
  'הערה — צריך לוודא שהצד הזה השתנה. הכרטיסים ועמוד הפרטים מקשרים אליו.'
const RTL_WITH_LEADING_ENGLISH =
  'newest/oldest — הערה: צריך לוודא ש-sortBy מחזיר את אותה התוצאה. הצד הזה השתנה.'
const ENGLISH = 'The English paragraph in the same answer must stay left-to-right: OpenAI GPT-5, 123 items.'

test('shipped artifacts exist and the factory exports the plugin shape', () => {
  assert.ok(existsSync(bundlePath), 'lib/client.js exists')
  for (const file of FONT_FILES) assert.ok(existsSync(join(fontsDir, file)), `fonts/${file} exists`)
  assert.ok(existsSync(join(fontsDir, 'OFL.txt')), 'fonts/OFL.txt ships the font license')
  assert.ok(statSync(bundlePath).size > 100_000, 'the bundle carries the embedded fonts')
  const bundleSource = readFileSync(bundlePath, 'utf8')
  assert.ok(bundleSource.includes('\\u0590-\\u05FF\\u0600-\\u06FF'), 'direction detection covers right-to-left scripts')

  const page = createPage()
  const exports = loadBundle(page)
  assert.equal(exports.name, 'rtl')
  assert.deepEqual([...exports.inject], [])
  assert.equal(typeof exports.apply, 'function')
})

test('applying installs one owned stylesheet with three embedded Vazirmatn faces', () => {
  const page = createPage()
  const exports = loadBundle(page)
  const { ctx, cleanups } = createContext()
  exports.apply(ctx)
  assert.equal(cleanups.length, 1)

  assert.equal(mountedStyles(page.document).length, 1)
  const css = styleText(page.document)
  assert.equal((css.match(/@font-face/g) ?? []).length, 3, 'three subset faces')
  assert.match(css, /font-family: 'Vazirmatn'/)
  assert.match(css, /font-weight:\s*100 900/)
  assert.match(css, /unicode-range:[^;]*U\+0600-06FF/, 'Arabic subset keeps its unicode range')
  assert.ok(!css.includes('__DSH_RTL_FONT_'), 'every font placeholder was replaced')

  const uris = fontUris(css)
  assert.equal(uris.length, 3, 'three data URIs')
  for (const base64 of uris) {
    const bytes = Buffer.from(base64, 'base64')
    assert.ok(bytes.length > 20_000, 'embedded face is a real font payload')
    assert.equal(bytes.subarray(0, 4).toString('ascii'), 'wOF2', 'embedded payload is WOFF2')
  }
})

test('the app text and code font tokens lead with Vazirmatn', () => {
  const page = createPage()
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)
  const css = styleText(page.document)

  assert.match(css, /html:root\s*\{/)
  assert.match(css, /--dsh-font-family-text-default:\s*'Vazirmatn'\s*,/)
  assert.match(css, /--dsh-font-family-code-default:[^;]*'Vazirmatn'/)
  assert.match(css, /'Segoe UI'/)
  assert.match(css, /Consolas/)
})

test('an RTL paragraph becomes an RTL block', () => {
  const page = createPage()
  const paragraph = addParagraph(page, RTL_SAMPLE)
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(paragraph.getAttribute('dir'), 'rtl')
  assert.equal(paragraph.hasAttribute('data-dsh-dir'), true)
})

test('a right-to-left sentence that starts with an English word stays RTL (the reported bug)', () => {
  const page = createPage()
  const paragraph = addParagraph(page, RTL_WITH_LEADING_ENGLISH)
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(paragraph.getAttribute('dir'), 'rtl', 'dominant script decides, not the first character')
})

test('a right-to-left sentence survives a long inline command token', () => {
  const page = createPage()
  const { paragraph, code } = addParagraphWithCode(page, RTL_SAMPLE, 'npm install @fontsource-variable/vazirmatn')
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(code.getAttribute('dir'), null, 'code never gets a direction vote')
  assert.equal(paragraph.getAttribute('dir'), 'rtl', 'the inline command is excluded from the vote')
})

test('an English paragraph stays LTR, even when it mentions one RTL word', () => {
  const page = createPage()
  const english = addParagraph(page, ENGLISH)
  const mostlyEnglish = addParagraph(page, 'The report mentions דוח in section two of the acceptance list.')
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(english.getAttribute('dir'), 'ltr')
  assert.equal(mostlyEnglish.getAttribute('dir'), 'ltr')
})

test('RTL code and the composer are never annotated', () => {
  const page = createPage()
  const pre = page.document.createElement('pre')
  pre.className = 'md-code-block'
  const code = page.document.createElement('code')
  code.textContent = 'const message = "שלום"'
  pre.appendChild(code)
  page.document.body.appendChild(pre)

  const editor = page.document.createElement('div')
  editor.setAttribute('data-lexical-editor', '')
  editor.setAttribute('contenteditable', 'true')
  const draft = page.document.createElement('p')
  draft.textContent = 'טיוטה בעברית'
  editor.appendChild(draft)
  page.document.body.appendChild(editor)

  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(code.getAttribute('dir'), null)
  assert.equal(pre.getAttribute('dir'), null)
  assert.equal(draft.getAttribute('dir'), null, 'Lexical owns the composer direction')
  assert.equal(editor.getAttribute('dir'), null)
})

test('RTL lists get an RTL list and RTL items so markers move right', () => {
  const page = createPage()
  const list = page.document.createElement('ol')
  const first = page.document.createElement('li')
  first.textContent = RTL_SAMPLE
  const second = page.document.createElement('li')
  second.textContent = 'עמוד פרטי הדובר אינו במשימה הזאת. הכרטיסים מקשרים אליו.'
  list.appendChild(first)
  list.appendChild(second)
  page.document.body.appendChild(list)

  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(list.getAttribute('dir'), 'rtl')
  assert.equal(first.getAttribute('dir'), 'rtl')
  assert.equal(second.getAttribute('dir'), 'rtl')
})

test('a user message bubble containing RTL text is annotated', () => {
  const page = createPage()
  const bubble = page.document.createElement('div')
  bubble.setAttribute('data-message-bubble', '')
  bubble.textContent = 'שלום! הפונט והטקסט המעורב צריכים להיראות תקינים.'
  page.document.body.appendChild(bubble)

  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  assert.equal(bubble.getAttribute('dir'), 'rtl')
})

test('streaming text updates re-vote the block', () => {
  const page = createPage()
  const paragraph = addParagraph(page, 'The answer is')
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)
  assert.equal(paragraph.getAttribute('dir'), 'ltr')

  // The assistant keeps streaming right-to-left text into the same paragraph.
  paragraph.textContent = `${RTL_SAMPLE} and a final English tail.`
  page.mutate([{ type: 'characterData', target: { parentElement: paragraph } }])
  page.flushFrames()
  assert.equal(paragraph.getAttribute('dir'), 'rtl', 'the block follows its current dominant script')
})

test('a textContent replacement re-votes the block (childList mutation path)', () => {
  const page = createPage()
  const paragraph = addParagraph(page, 'Starting in English only')
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)
  assert.equal(paragraph.getAttribute('dir'), 'ltr')

  // Setting textContent replaces the children: the observer sees a childList
  // record whose target is the paragraph, not a characterData record.
  paragraph.textContent = RTL_WITH_LEADING_ENGLISH
  page.mutate([{ type: 'childList', target: paragraph, addedNodes: [] }])
  page.flushFrames()
  assert.equal(paragraph.getAttribute('dir'), 'rtl')
})

test('new blocks added later are annotated', () => {
  const page = createPage()
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  const paragraph = page.document.createElement('p')
  paragraph.textContent = RTL_SAMPLE
  page.document.body.appendChild(paragraph)
  page.mutate([{ type: 'childList', addedNodes: [paragraph] }])
  page.flushFrames()
  assert.equal(paragraph.getAttribute('dir'), 'rtl')
})

test('nothing mirrors the layout or adds page UI', () => {
  const page = createPage()
  const exports = loadBundle(page)
  const { ctx } = createContext()
  exports.apply(ctx)

  const html = page.document.documentElement
  assert.equal(html.getAttribute('dir'), null, 'the document direction is untouched')
  assert.equal(html.getAttribute('data-dsh-rtl-mode'), null, 'no mirror marker')
  assert.equal(page.document.body.children.length, 0, 'no button or other page UI is added')
  const css = styleText(page.document)
  assert.ok(!css.includes('direction: rtl'), 'no RTL layout rule')
  assert.ok(!css.includes('unicode-bidi: plaintext')
    || !/\[data-message-bubble\][\s\S]{0,80}plaintext/.test(css), 'no first-strong prose rule')
})

test('applying twice replaces the stale stylesheet instead of duplicating it', () => {
  const page = createPage()
  const exports = loadBundle(page)
  const first = createContext()
  exports.apply(first.ctx)
  const second = createContext()
  exports.apply(second.ctx)

  assert.equal(mountedStyles(page.document).length, 1, 'one stylesheet after two activations')
})

test('disposal removes the stylesheet, the annotations and the observer', () => {
  const page = createPage()
  const paragraph = addParagraph(page, RTL_SAMPLE)
  const exports = loadBundle(page)
  const { ctx, cleanups } = createContext()
  exports.apply(ctx)
  assert.equal(paragraph.getAttribute('dir'), 'rtl')

  cleanups[0]()

  assert.equal(mountedStyles(page.document).length, 0, 'stylesheet removed')
  assert.equal(paragraph.getAttribute('dir'), null, 'annotation removed')
  assert.equal(paragraph.hasAttribute('data-dsh-dir'), false, 'marker removed')
  assert.ok(page.observers.every((observer) => observer.disconnected), 'observer disconnected')
})

test('the plugin needs neither localStorage nor navigator', () => {
  const page = createPage()
  const exports = loadBundle(page)
  const { ctx } = createContext()
  assert.doesNotThrow(() => exports.apply(ctx))
})

/* ------------------------------------------------------------------ *
 * Runner
 * ------------------------------------------------------------------ */

let failures = 0
for (const { title, body } of tests) {
  try {
    body()
    console.log(`ok   ${title}`)
  } catch (error) {
    failures += 1
    console.error(`FAIL ${title}`)
    console.error(error instanceof Error ? error.stack : error)
  }
}
console.log(`\n${tests.length - failures}/${tests.length} tests passed`)
if (failures > 0) process.exitCode = 1
