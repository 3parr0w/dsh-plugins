/**
 * Build `lib/client.js` — the lazy-CJS browser bundle the DSH Web boot loads —
 * from the readable `src/client.js` module, inlining the bundled WOFF2 font
 * files as base64 `@font-face` sources.
 *
 * Why inline: the Web boot can hand a client plugin its script either over the
 * Host's `/plugins` route (web profile) or through a shell-owned bundle carrier
 * (desktop app). A `data:` URL in the stylesheet works in both carriers and
 * needs no runtime asset route, so the font is embedded in the bundle instead
 * of published as a separate asset.
 *
 * The harness client module system wraps every plugin bundle in one factory
 * registration (`window.__ModuleLoader__.load({ id, factory })`): executing the
 * script only registers the factory, and the module body runs when the plugin
 * is first materialized. The shipped packages are produced by the harness
 * tsdown preset; this package builds outside that repository, so this script
 * emits the same registration format (the harness also ships a hand-written
 * template in exactly this shape, so no build tool is required).
 *
 * Usage: node scripts/build-client.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))

/** Browser module id: the boot graph keys bundles by their package name. */
const packageName = packageJson.name
const sourcePath = join(packageRoot, 'src', 'client.js')
const outputPath = join(packageRoot, 'lib', 'client.js')
const fontDir = join(packageRoot, 'fonts')

/** Build-time placeholder -> bundled font file. Each is inlined as a data URI. */
const FONT_FILES = {
  __DSH_RTL_FONT_ARABIC__: 'Vazirmatn-arabic.woff2',
  __DSH_RTL_FONT_LATIN_EXT__: 'Vazirmatn-latin-ext.woff2',
  __DSH_RTL_FONT_LATIN__: 'Vazirmatn-latin.woff2',
}

/** WOFF2 files start with the ASCII tag `wOF2`. */
const WOFF2_MAGIC = 'wOF2'

/**
 * Read one bundled font and turn it into a `data:` URI.
 * @param file - file name inside `fonts/`.
 * @returns a `data:font/woff2;base64,...` URI.
 * @throws Error naming the file when it is missing, empty or not WOFF2.
 */
async function fontDataUri(file) {
  const bytes = await readFile(join(fontDir, file))
  if (bytes.length === 0) throw new Error(`fonts/${file} is empty`)
  if (bytes.subarray(0, 4).toString('ascii') !== WOFF2_MAGIC) {
    throw new Error(`fonts/${file} is not a WOFF2 file (bad magic)`)
  }
  return `data:font/woff2;base64,${bytes.toString('base64')}`
}

const source = await readFile(sourcePath, 'utf8')

let body = source
let inlined = 0
for (const [placeholder, file] of Object.entries(FONT_FILES)) {
  if (!body.includes(placeholder)) throw new Error(`src/client.js does not reference ${placeholder}`)
  const uri = await fontDataUri(file)
  body = body.split(placeholder).join(uri)
  inlined += 1
  console.log(`inlined fonts/${file} (${Math.round(uri.length / 1024)} KiB as data URI)`)
}
if (/__DSH_RTL_FONT_[A-Z_]+__/.test(body)) throw new Error('an unreplaced font placeholder remains')

body = body.replace(/^export /gm, '')

const indented = body
  .replace(/\s+$/, '')
  .split('\n')
  .map((line) => (line === '' ? '' : `\t\t${line}`))
  .join('\n')

const banner = `window.__ModuleLoader__.load({
\tid: ${JSON.stringify(packageName)},
\tfactory: (require) => {
\t\tvar module = { exports: {} };
\t\tvar exports = module.exports;
\t\tObject.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
`

const footer = `\t\texports.apply = apply;
\t\texports.inject = inject;
\t\texports.name = name;
\t\treturn module.exports;
\t}
});
`

const bundle = `${banner}${indented}\n${footer}`

await mkdir(join(packageRoot, 'lib'), { recursive: true })
await writeFile(outputPath, bundle, 'utf8')
console.log(`built ${outputPath} (${bundle.length} bytes, ${inlined} font faces) for ${packageName}`)
