#!/usr/bin/env node
/**
 * Build the browser entry from the plain-JavaScript source into the
 * `window.__ModuleLoader__.load({ id, factory })` artifact DSH's Client module
 * graph serves under the package's `./client` export. No bundler or duplicate
 * React install is involved: the host module table supplies React.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'))
const source = await readFile(join(packageRoot, 'src', 'client.js'), 'utf8')

const body = source.replace(/^export\s+/gm, '')
if (/^\s*(?:import|export)\b/m.test(body)) {
  throw new Error('browser source still contains a static import or export after stripping')
}

const banner = [
  `window.__ModuleLoader__.load({`,
  `  id: ${JSON.stringify(manifest.name)},`,
  `  factory(require) {`,
  `    'use strict';`,
  `    const React = require('react');`,
  '',
].join('\n')

const footer = [
  '',
  '    return { name, inject, apply };',
  '  },',
  '});',
  '',
].join('\n')

const output = banner + body.replace(/\s+$/, '') + footer
const outputPath = join(packageRoot, 'lib', 'client.js')

await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, output, 'utf8')
console.log(`built lib/client.js (${Buffer.byteLength(output, 'utf8')} bytes) for ${manifest.name}`)
