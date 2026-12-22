/**
 * Build `lib/client.js`, the lazy-CJS browser bundle loaded by DSH Web, from
 * the readable plain-JavaScript source in `src/client.js`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
const source = await readFile(join(packageRoot, 'src', 'client.js'), 'utf8')
const body = source.replace(/^export /gm, '')
const indented = body
  .replace(/\s+$/, '')
  .split('\n')
  .map((line) => (line === '' ? '' : `\t\t${line}`))
  .join('\n')
const banner = `window.__ModuleLoader__.load({
\tid: ${JSON.stringify(packageJson.name)},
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
await writeFile(join(packageRoot, 'lib', 'client.js'), bundle, 'utf8')
console.log(`built lib/client.js (${bundle.length} bytes) for ${packageJson.name}`)
