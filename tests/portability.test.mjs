import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test, { after } from 'node:test'
import { checkPortability } from '@vertique/ui-build/portability'

const roots = []
after(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))

const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text)
}

// Installs a synthetic package whose every export has real types and import files.
function install(root, name, { entries = { '.': 'index' }, files = {}, manifest = {} } = {}) {
  const dir = join(root, 'node_modules', name)
  const exports = {}
  for (const [key, base] of Object.entries(entries)) {
    exports[key] = { types: `./${base}.d.ts`, import: `./${base}.js` }
    write(join(dir, `${base}.js`), 'export {}\n')
    write(join(dir, `${base}.d.ts`), 'export {}\n')
  }
  for (const [file, text] of Object.entries(files)) write(join(dir, file), text)
  write(join(dir, 'package.json'), JSON.stringify({
    name, version: '1.0.0', type: 'module', exports, ...manifest,
  }))
}

function workspace(view) {
  const root = mkdtempSync(join(tmpdir(), 'portability-'))
  roots.push(root)
  write(join(root, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  write(join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { module: 'NodeNext', moduleResolution: 'NodeNext', strict: true },
  }))
  // A real installed vendor, so ordinary type checking of the leaks below succeeds.
  install(root, 'vendor-lib', {
    files: {
      'index.d.ts': 'export interface Thing { id: string }\nexport declare class Base { protected id: string }\n',
      'index.js': 'export class Base {}\n',
    },
  })
  install(root, '@vertique/ui-core', { files: { 'index.d.ts': 'export interface Part { name: string }\n' } })
  install(root, '@sample/view', view)
  return root
}

const check = view => () => checkPortability({ root: workspace(view), packages: ['@sample/view'] })
const leaksFrom = entry => error =>
  error.message.includes('vendor-lib') && error.message.includes(entry)

test('accepts a clean graph with unreachable implementation and local cycles', () => {
  assert.doesNotThrow(check({
    manifest: { dependencies: { '@vertique/ui-core': '1.0.0' } },
    files: {
      'index.d.ts': "export * from './a.js'\nexport type { Part } from '@vertique/ui-core'\n",
      'a.d.ts': "import type { B } from './b.js'\nexport interface A { b?: B }\n",
      'b.d.ts': "import type { A } from './a.js'\nexport interface B { a?: A }\n",
      'internal.d.ts': "import type { Thing } from 'vendor-lib'\nexport type Hidden = Thing\n",
      'internal.js': "import 'vendor-lib'\nexport {}\n",
    },
  }))
})

test('rejects a vendor type reached through a transitive re-export with an inline import', () => {
  assert.throws(check({
    files: {
      'index.d.ts': "export * from './mid.js'\n",
      'mid.d.ts': "export type Shape = import('vendor-lib').Thing\n",
    },
  }), leaksFrom('@sample/view'))
})

test('rejects a public class that inherits from an imported vendor class', () => {
  assert.throws(check({
    files: {
      'index.d.ts': "export { Local as Widget } from './local.js'\n",
      'local.d.ts': "import { Base } from 'vendor-lib'\nexport declare class Local extends Base {}\n",
    },
  }), leaksFrom('@sample/view'))
})

test('rejects a vendor leak that appears only in a secondary entry', () => {
  assert.throws(check({
    entries: { '.': 'index', './extra': 'extra' },
    files: { 'extra.d.ts': "export type { Thing } from 'vendor-lib'\n" },
  }), leaksFrom('@sample/view/extra'))
})

test('rejects a vendor declared as a peer dependency', () => {
  assert.throws(check({
    manifest: { peerDependencies: { 'vendor-lib': '^1.0.0' } },
  }), /vendor-lib/)
})

test('rejects an unresolved import in a declaration file', () => {
  assert.throws(check({ files: { 'index.d.ts': "export type { Gone } from './missing.js'\n" } }))
})

test('rejects an invalid declaration file', () => {
  assert.throws(check({ files: { 'index.d.ts': 'export declare const broken: ;\n' } }))
})

test('accepts only the reviewed declaration path and never accepts it in strict mode', () => {
  const shape = "export type Shape = import('vendor-lib').Thing\n"
  const root = workspace({ files: { 'index.d.ts': "export * from './mid.js'\n", 'mid.d.ts': shape } })
  const audit = { root, packages: ['@sample/view'], baseline: {} }
  assert.throws(() => checkPortability(audit), error => {
    const match = error.message.match(/@sample\/view -> (vendor-lib [0-9a-f]{64}) via/)
    if (!match) return false
    audit.baseline['@sample/view'] = [match[1]]
    return true
  })
  checkPortability(audit)
  assert.throws(() => checkPortability({ ...audit, strict: true }), leaksFrom('@sample/view'))

  const file = join(root, 'node_modules/@sample/view/mid.d.ts')
  write(file, '// Comment only\n' + shape)
  checkPortability(audit)
  write(file, shape + 'export interface More { value: Shape }\n')
  assert.throws(() => checkPortability(audit), leaksFrom('@sample/view'))
  write(file, 'export type Shape = string\n')
  assert.throws(() => checkPortability(audit), /Stale portability baseline/)
})

test('checks the consumer itself and rejects direct vendor use even when the vendor is installed', () => {
  const root = workspace({})
  const audit = { root, packages: ['@sample/view'], examples: { 'consumer.ts': ['@sample/view'] } }
  write(join(root, 'consumer.ts'), "export type Input = import('vendor-lib').Thing\n")
  assert.throws(() => checkPortability(audit), /Consumer must import a public entry: vendor-lib/)
  write(join(root, 'consumer.ts'), 'const input: number = "broken"\n')
  assert.throws(() => checkPortability(audit), /TS2322/)
})

test('rejects ambient references that bypass the package graph', () => {
  assert.throws(check({
    files: { 'index.d.ts': '/// <reference path="./hidden.d.ts" />\nexport {}\n', 'hidden.d.ts': 'export {}\n' },
  }), /Unexpected declaration reference/)
})

test('rejects a second declaration branch hidden behind a require condition', () => {
  assert.throws(check({
    manifest: {
      exports: { '.': { require: { types: './other.d.cts' }, types: './index.d.ts', import: './index.js' } },
    },
    files: { 'other.d.cts': "export type { Thing } from 'vendor-lib'\n" },
  }), /explicit ESM types and import targets/)
})

// A types-only `./react` entry is audited by its own rule, never as an index declaration.
function withFramework(file, extra = {}) {
  const root = workspace({
    entries: { '.': 'dist/index' },
    files: { 'dist/index.d.ts': 'export interface Element1 { name: string }\n', 'dist/react.d.ts': file, ...extra.files },
  })
  const dir = join(root, 'node_modules/@sample/view')
  write(join(dir, 'package.json'), JSON.stringify({
    name: '@sample/view', version: '1.0.0', type: 'module',
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' }, './react': { types: './dist/react.d.ts' }, ...extra.exports },
  }))
  return () => checkPortability({ root, packages: ['@sample/view'], strict: true })
}

const reactEntry = "import type { DetailedHTMLProps } from 'react'\nimport type { Element1 } from './index.js'\n" +
  "type Props = Partial<Pick<Element1, 'name'>>\ndeclare module 'react' { namespace JSX { interface IntrinsicElements { 'x-a': Props } } }\nexport {}\n"

test('accepts a framework entry that only augments its framework from the package entry', () => {
  assert.doesNotThrow(withFramework(reactEntry))
})

test('rejects a framework entry that imports another vendor or a runtime value', () => {
  assert.throws(withFramework(reactEntry.replace("'react' {", "'vendor-lib' {")), /may not augment vendor-lib/)
  assert.throws(withFramework("import type { Thing } from 'vendor-lib'\n" + reactEntry), /may not import vendor-lib/)
  assert.throws(withFramework("import { Element1 } from './index.js'\n" + reactEntry), /must use import type/)
  assert.throws(withFramework(reactEntry + 'export const value = 1\n'), /unexpected statement/)
})

test('rejects a framework entry without a module marker or with a runtime branch', () => {
  assert.throws(withFramework(reactEntry.replace('export {}\n', '')), /must be a module with export \{\}/)
  assert.throws(withFramework(reactEntry, {
    exports: { './react': { types: './dist/react.d.ts', import: './dist/react.js' } },
  }), /types-only \.\/react export/)
})

test('rejects an index declaration that imports a framework entry', () => {
  assert.throws(withFramework(reactEntry, { files: { 'dist/index.d.ts': "export * from './react.js'\n" } }),
    /Unresolved import: react/)
})

test('rejects a framework entry that reaches a file that is not a declared entry, inline imports and reference directives', () => {
  assert.throws(withFramework(reactEntry.replace("'./index.js'", "'./hidden.js'"), {
    files: { 'dist/hidden.d.ts': 'export interface Element1 { name: string }\n' },
  }), /may not import \.\/hidden\.js/)
  assert.throws(withFramework(reactEntry.replace("'./index.js'", "'./react.js'")), /may not import \.\/react\.js/)
  assert.throws(withFramework(reactEntry + "type Key = import('vendor-lib').Thing\n"), /may not use an inline import type/)
  assert.throws(withFramework('/// <reference types="vendor-lib" />\n' + reactEntry), /may not use a reference directive/)
})
