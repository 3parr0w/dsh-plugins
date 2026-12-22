#!/usr/bin/env node
/** Dependency-free static checks for the generated bundle. */

import assert from 'node:assert/strict'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
const { localeDictionaries } = await import(pathToFileURL(join(root, 'src', 'client.js')).href)
const { TOKEN_USAGE_PROJECTION_KEY } = await import(pathToFileURL(join(root, 'src', 'usage.js')).href)
const read = path => readFile(join(root, path), 'utf8')

// Reserved identity and bundle wiring.
assert.equal(manifest.name, '@dsh-local/view-be2bc498-67b4-46d9-a75b-df8303ad7958')
assert.equal(manifest.version, '0.1.0')
assert.equal(manifest.private, true)
assert.equal(manifest.type, 'module')
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml')
assert.equal(manifest.dsh?.client?.platform, 'web')
assert.equal(manifest.dsh?.client?.immediately, true)
assert.equal(manifest.dependencies, undefined)

// The patch is a plain JSON-compatible YAML array with only insert operations.
const patch = JSON.parse(await read('cordis.patch.yml'))
assert.ok(Array.isArray(patch) && patch.length > 0)
for (const operation of patch) {
  assert.deepEqual(Object.keys(operation), ['insert'])
  assert.ok(Array.isArray(operation.insert) && operation.insert.length > 0)
  for (const row of operation.insert) {
    assert.equal(typeof row.id, 'string')
    assert.ok(row.id.startsWith(`${manifest.name}:`), `insert id must be package-prefixed: ${row.id}`)
    assert.equal(row.name, manifest.name)
  }
}

// Every export target and every runtime file named by this bundle exists.
const exportsMap = manifest.exports
for (const [subpath, target] of Object.entries(exportsMap)) {
  assert.equal(typeof target, 'string', `export ${subpath} must be a single target`)
  if (target.includes('*')) continue
  await lstat(join(root, target))
}
for (const file of ['index.js', 'lib/client.js', 'src/usage.js', 'src/projection.js', 'icon.svg', 'README.md']) {
  await lstat(join(root, file))
}
for (const [locale, entries] of Object.entries(localeDictionaries)) {
  const resource = JSON.parse(await read(`locale/${locale}.json`))
  assert.ok(resource.meta?.title?.length > 0, `locale ${locale} lacks meta.title`)
  assert.ok(resource.meta?.description?.length > 0, `locale ${locale} lacks meta.description`)
  assert.ok(Object.keys(entries).length > 0)
}

// The Host and Client halves name the same projection key.
const clientSource = await read('src/client.js')
const keyMatch = /const TOKEN_USAGE_KEY = '([^']+)'/.exec(clientSource)
assert.equal(keyMatch?.[1], TOKEN_USAGE_PROJECTION_KEY)
const panelMatch = /const PANEL_ID = '([^']+)'/.exec(clientSource)
assert.equal(panelMatch?.[1], manifest.name)

// All UI copy goes through the registered dictionary and all locales are complete.
const dictionaryKeys = Object.keys(localeDictionaries.en).sort()
for (const [locale, entries] of Object.entries(localeDictionaries)) {
  assert.deepEqual(Object.keys(entries).sort(), dictionaryKeys, `locale ${locale} key set differs from en`)
  for (const [key, value] of Object.entries(entries)) {
    assert.equal(typeof value, 'string', `${locale}.${key} must be a string`)
    assert.ok(value.length > 0, `${locale}.${key} must not be empty`)
  }
}
const usedKeys = new Set()
for (const match of clientSource.matchAll(/\b(?:t|translate)\('([^']+)'/g)) usedKeys.add(match[1])
for (const key of usedKeys) {
  for (const locale of Object.keys(localeDictionaries)) {
    assert.ok(Object.hasOwn(localeDictionaries[locale], key), `${locale} is missing UI key ${key}`)
  }
}

// Colors use only theme variables that the running Client Theme provider listed.
const reportedColorTokens = new Set([
  '--dsw-alias-bg-base',
  '--dsw-alias-bg-layer-1',
  '--dsw-alias-bg-layer-2',
  '--dsw-alias-bg-overlay',
  '--dsw-alias-border-l1',
  '--dsw-alias-border-l2',
  '--dsw-alias-brand-primary',
  '--dsw-alias-label-primary',
  '--dsw-alias-label-secondary',
  '--dsw-alias-state-error-primary',
  '--dsw-alias-state-idle-primary',
  '--dsw-alias-state-success-primary',
  '--dsw-alias-state-warn-primary',
  '--dsw-specific-sidebar-fill',
])
for (const match of clientSource.matchAll(/--dsw-alias-[a-z0-9-]+/g)) {
  assert.ok(reportedColorTokens.has(match[0]), `unreported theme token used: ${match[0]}`)
}
assert.ok(!clientSource.includes("from '@deepseek-ai/"))
assert.ok(!clientSource.includes("from \"@deepseek-ai/"))

// Built loader artifact is current, names this package, and has no static imports.
const built = await read('lib/client.js')
assert.ok(built.includes('window.__ModuleLoader__.load({'))
assert.ok(built.includes(`id: ${JSON.stringify(manifest.name)}`))
assert.ok(built.includes('return { name, inject, apply };'))
assert.ok(!/^\s*(?:import|export)\b/m.test(built))
assert.ok(!built.includes('sourceMappingURL'))

// No symlinks may leave the package; inspect every shipped tree entry.
const symlinks = []
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === '.research' || entry.name === 'node_modules') continue
    const path = join(dir, entry.name)
    const info = await lstat(path)
    if (info.isSymbolicLink()) symlinks.push(relative(root, path))
    else if (info.isDirectory()) await walk(path)
  }
}
await walk(root)
assert.deepEqual(symlinks, [], `unexpected symlinks: ${symlinks.join(', ')}`)

// The metadata icon is a small self-contained SVG.
const icon = await read('icon.svg')
assert.ok(Buffer.byteLength(icon, 'utf8') <= 256 * 1024)
assert.ok(/^<svg\b/.test(icon) && /viewBox="0 0 36 36"/.test(icon))
assert.ok(!/<(?:script|foreignObject|image)\b/i.test(icon))

console.log(`package checks passed: ${usedKeys.size} UI keys, ${Object.keys(localeDictionaries).length} locales, ${built.length} built bytes`)
