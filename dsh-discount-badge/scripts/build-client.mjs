/**
 * Build `lib/client.js` — the lazy-CJS browser bundle the DSH Web boot loads —
 * from `src/schedule.js` (the pricing calendar) followed by `src/client.js`
 * (React component and plugin body).
 *
 * The two sources are plain ES modules so tests can import the calendar
 * directly; the browser bundle is one module, so they are concatenated and
 * their `export` keywords stripped before being wrapped in the single factory
 * registration the harness client module system expects
 * (`window.__ModuleLoader__.load({ id, factory })`). The harness ships a
 * hand-written template in exactly this shape, so no build tool is required.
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
const outputPath = join(packageRoot, 'lib', 'client.js')

/** Source files, concatenated in this order; later files may use earlier names. */
const SOURCES = ['src/schedule.js', 'src/client.js']

let body = ''
for (const file of SOURCES) {
  const source = await readFile(join(packageRoot, file), 'utf8')
  body += `// ---------- ${file} ----------\n${source.replace(/^export /gm, '')}\n`
}

if (/(^|\n)\s*(import|export)\b/.test(body)) {
  throw new Error('an import or export statement survived the rewrite')
}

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
console.log(`built ${outputPath} (${bundle.length} bytes) for ${packageName}`)
