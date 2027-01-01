import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const packed = join(import.meta.dirname, 'target/tarballs')
const version = JSON.parse(await readFile(join(import.meta.dirname, '../package.json'), 'utf8')).version
const archive = `vertique-ui-build-${version}.tgz`
const json = async file => JSON.parse(await readFile(file, 'utf8'))

async function installBuilder(root) {
  const dir = join(import.meta.dirname, '../packages/vertique-ui-build')
  await mkdir(packed, { recursive: true })
  await rm(join(packed, archive), { force: true })
  execFileSync('pnpm', ['pack', '--pack-destination', packed], { cwd: dir, stdio: 'inherit' })
  await copyFile(join(packed, archive), join(root, archive))
  await writeFile(join(root, 'package.json'), JSON.stringify({
    private: true, type: 'module', devDependencies: { '@vertique/ui-build': 'file:./' + archive },
  }))
  execFileSync('pnpm', ['install', '--ignore-scripts', '--prefer-offline'], { cwd: root, stdio: 'inherit' })
  const pkg = await json(join(root, 'node_modules/@vertique/ui-build/package.json'))
  assert.equal(pkg.name, '@vertique/ui-build')
  assert.equal(pkg.version, version)
  assert.deepEqual(pkg.dependencies, {
    '@formatjs/icu-messageformat-parser': '3.5.23', '@formatjs/cli': '6.24.7', '@formatjs/ts-transformer': '4.5.3', typescript: '6.0.3', vite: '8.4.4',
  })
  assert.deepEqual({ ...pkg.peerDependencies, ...pkg.optionalDependencies }, {})

  // Resolve the public entry from the isolated project, outside the workspace.
  const entry = join(root, 'build.mjs')
  await writeFile(entry, "export { readPackages, buildPackages } from '@vertique/ui-build'\nexport { checkPortability } from '@vertique/ui-build/portability'")
  return import(pathToFileURL(entry))
}

async function writeSample(root, { source, exports, customElements = 'dist/custom-elements.json' } = {}) {
  const dir = join(root, 'packages/sample-ui')
  await mkdir(join(dir, 'src/main/ts'), { recursive: true })
  await writeFile(join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, noEmit: true,
      paths: { '@sample/sample-ui': ['./packages/sample-ui/src/main/ts/index.ts'] },
    },
  }))
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    name: '@sample/sample-ui', version, type: 'module',
    exports: exports ?? { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    ...customElements && { customElements },
  }))
  await writeFile(join(dir, 'src/main/ts/index.ts'), source ?? `
    export interface SampleItem extends HTMLElement { quantity: number }
    declare global { interface HTMLElementTagNameMap { 'sample-item': SampleItem } }
    export function registerSample() {
      customElements.define('sample-item', class extends HTMLElement { quantity = 1 })
    }
  `)
  return dir
}

test('packed ui-build builds a typed element without a foundation workspace or Lit', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ui-build-consumer-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { readPackages, buildPackages } = await installBuilder(root)
  const dir = await writeSample(root)
  const packages = readPackages(root, { scope: '@sample', npmOnly: [] })
  assert.deepEqual([...packages.keys()], ['sample-ui'])
  const options = {
    root, packages, version, elements: { 'sample-ui': { 'sample-item': 'index' } }, names: ['sample-ui'],
  }

  await buildPackages(options)

  const dist = join(dir, 'dist')
  const entry = join(dist, 'index.js')
  assert.equal(typeof (await import(pathToFileURL(entry))).registerSample, 'function')
  const types = await readFile(join(dist, 'index.d.ts'), 'utf8')
  assert.match(types, /['"]sample-item['"]:\s*SampleItem/)
  assert.match(types, /quantity:\s*number/)
  const [module] = (await json(join(dist, 'custom-elements.json'))).modules
  assert.equal(module.path, 'dist/index.js')
  const [element] = module.declarations
  assert.equal(element.tagName, 'sample-item')
  assert.equal(element.name, 'SampleItem')
  assert.equal(element.members.find(member => member.name === 'quantity')?.type.text, 'number')
  assert.equal('events' in element, false, 'an element without an event map has no events key')
  assert.equal(existsSync(join(dist, 'react.d.ts')), false, 'no framework entry without an export')

  const assets = join(dir, 'dist-java/META-INF/vertique-ui/sample-ui')
  const bytes = await readFile(join(assets, 'index.js'))
  assert.deepEqual(bytes, await readFile(entry))
  const lines = (await readFile(join(assets, 'manifest.properties'), 'utf8')).trim().split('\n')
  assert.deepEqual(Object.fromEntries(lines.map(line => line.split('='))), {
    format: '1', name: 'sample-ui', version, coreMajor: '0',
    'sha256.index.js': createHash('sha256').update(bytes).digest('hex'),
  })

  await assert.rejects(async () => buildPackages({ ...options, names: ['unknown-ui'] }), /unknown-ui/)
  await assert.rejects(async () => buildPackages({
    ...options, elements: { 'sample-ui': { 'missing-item': 'index' } },
  }), /missing-item/)
})

test('Java assets link lazy imports and refuse runtime paths that cannot be checked', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ui-build-lazy-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { readPackages, buildPackages } = await installBuilder(root)
  const dir = await writeSample(root)
  const packages = readPackages(root, { scope: '@sample' })
  const sample = packages.get('sample-ui')
  const options = {
    root, packages, version, elements: { 'sample-ui': { 'sample-item': 'index' } },
  }
  const entry = sample.entries.index
  const source = await readFile(entry, 'utf8')
  await writeFile(join(dir, 'src/main/ts/lit.d.ts'), "declare module 'lit' { export const nothing: symbol }")
  await writeFile(entry, `/// <reference path="./lit.d.ts" />
${source}
export const lazy = async () => (await import('lit')).nothing
`)
  await buildPackages(options)
  assert.match(await readFile(join(dir, 'dist/index.js'), 'utf8'), /import\(["']lit["']\)/)
  const linked = await readFile(join(dir, 'dist-java/META-INF/vertique-ui/sample-ui/index.js'), 'utf8')
  assert.match(linked, /import\("\.\.\/ui-core\/runtime-lit\.js"\)/)

  await writeFile(entry, source + 'export const lazy = (path: string) => import(path)')
  await assert.rejects(() => buildPackages(options), /non-literal/i)
  for (const [id, range, error] of [
    ['@vertique/ui-core', '^' + version, /Unpinned/],
    ['@vertique/ui-build', version, /Development tool/],
    ['@vertique/ui-testing', version, /Development tool/],
  ]) {
    sample.pkg.dependencies = { [id]: range }
    await assert.rejects(() => buildPackages(options), error)
  }
})

const documented = `
  export interface SampleChange { readonly quantity: number }
  /** Every event the sample fires. */
  export interface SampleItemEventMap {
    /** Fires when the quantity changes. */
    'sample-change': CustomEvent<SampleChange>
    'sample-reset': CustomEvent<Record<string, never>>
  }
  export interface SampleItem extends HTMLElement {
    /** How many. */
    quantity: number
    /** Counted by the element. */
    readonly total: number
    /** Adds an amount. */
    add(amount: number, note?: string): Promise<boolean>
    clear(): void
  }
  declare global { interface HTMLElementTagNameMap { 'sample-item': SampleItem } }
  export function registerSample() {
    customElements.define('sample-item', class extends HTMLElement { quantity = 1 })
  }
`
const frameworkExports = {
  '.': { types: './dist/index.d.ts', import: './dist/index.js' },
  './react': { types: './dist/react.d.ts' },
  './vue': { types: './dist/vue.d.ts' },
}

async function buildDocumented(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), 'ui-build-elements-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { readPackages, buildPackages } = await installBuilder(root)
  const dir = await writeSample(root, { source: documented, ...options })
  const packages = readPackages(root, { scope: '@sample' })
  const config = { root, packages, version, elements: { 'sample-ui': { 'sample-item': 'index' } }, names: ['sample-ui'] }
  return { dir, run: (change = {}) => buildPackages({ ...config, ...change }) }
}

test('the manifest lists read-only fields, methods and the events of the event map', async t => {
  const { dir, run } = await buildDocumented(t)
  await run()
  const [element] = (await json(join(dir, 'dist/custom-elements.json'))).modules[0].declarations
  const members = Object.fromEntries(element.members.map(member => [member.name, member]))
  assert.deepEqual(Object.keys(members), ['quantity', 'total', 'add', 'clear'])
  assert.deepEqual(members.quantity, { name: 'quantity', kind: 'field', type: { text: 'number' }, description: 'How many.' })
  assert.deepEqual(members.total, {
    name: 'total', kind: 'field', type: { text: 'number' }, description: 'Counted by the element.', readonly: true,
  })
  assert.deepEqual(members.add, {
    name: 'add', kind: 'method', description: 'Adds an amount.',
    parameters: [{ name: 'amount', type: { text: 'number' } }, { name: 'note', type: { text: 'string' }, optional: true }],
    return: { type: { text: 'Promise<boolean>' } },
  })
  assert.deepEqual(members.clear.parameters, [])
  assert.deepEqual(members.clear.return, { type: { text: 'void' } })
  assert.deepEqual(element.events, [
    { name: 'sample-change', type: { text: 'CustomEvent<SampleChange>' }, description: 'Fires when the quantity changes.' },
    { name: 'sample-reset', type: { text: 'CustomEvent<Record<string, never>>' }, description: '' },
  ])
})

test('a declared framework export writes a types-only entry for each element and nothing else', async t => {
  const { dir, run } = await buildDocumented(t, { exports: frameworkExports })
  await run()
  const react = await readFile(join(dir, 'dist/react.d.ts'), 'utf8')
  assert.match(react, /import type \{ SampleItem, SampleItemEventMap \} from '\.\/index\.js'/)
  assert.match(react, /Partial<Pick<SampleItem, 'quantity'>>/)
  assert.match(react, /declare module 'react'/)
  assert.match(react, /export \{\}/)
  assert.doesNotMatch(react, /total|readonly/)
  const vue = await readFile(join(dir, 'dist/vue.d.ts'), 'utf8')
  assert.match(vue, /declare module 'vue'/)
  assert.equal(existsSync(join(dir, 'dist/svelte.d.ts')), false)
  assert.doesNotMatch(await readFile(join(dir, 'dist/index.d.ts'), 'utf8'), /react|vue/)
})

test('a framework export must be types-only and needs an element to describe', async t => {
  const { run } = await buildDocumented(t, {
    exports: { '.': frameworkExports['.'], './react': { types: './dist/react.d.ts', import: './dist/react.js' } },
  })
  await assert.rejects(() => run(), /\.\/react export must be exactly/)

  const bare = await buildDocumented(t, { exports: frameworkExports, customElements: false })
  await assert.rejects(() => bare.run({ elements: {} }), /framework export needs the package to declare elements/)
})

test('an element without an event map still lists its methods and read-only fields, and no events', async t => {
  const { dir, run } = await buildDocumented(t, {
    source: documented.replace(/\s*\/\*\* Every event[\s\S]*?\n  }\n(?=  export interface SampleItem )/, '\n')
      .replace('clear(): void', 'clear(...parts: string[]): void'),
  })
  await run()
  const [element] = (await json(join(dir, 'dist/custom-elements.json'))).modules[0].declarations
  assert.equal('events' in element, false)
  assert.equal(element.members.find(member => member.name === 'total').readonly, true)
  const clear = element.members.find(member => member.name === 'clear')
  assert.equal(clear.kind, 'method')
  assert.deepEqual(clear.parameters, [{ name: 'parts', type: { text: 'string[]' }, rest: true }])
})

test('an event map must be exported from the element entry, and a type alias works', async t => {
  const hidden = await buildDocumented(t)
  await writeFile(join(hidden.dir, 'src/main/ts/item.ts'), documented)
  await writeFile(join(hidden.dir, 'src/main/ts/index.ts'),
    "export type { SampleItem } from './item.js'\nexport { registerSample } from './item.js'\n")
  await assert.rejects(() => hidden.run(), /SampleItemEventMap is declared for sample-item but not exported from the index\.ts entry/)
  const alias = await buildDocumented(t, {
    source: documented.replace(/export interface SampleItemEventMap (\{[\s\S]*?\n  \})/, 'export type SampleItemEventMap = $1'),
  })
  await alias.run()
  const [element] = (await json(join(alias.dir, 'dist/custom-elements.json'))).modules[0].declarations
  assert.deepEqual(element.events.map(event => event.name), ['sample-change', 'sample-reset'])
})

// ---- messages -------------------------------------------------------------------------------------------------

const messageTools = await import('../packages/vertique-ui-build/messages.mjs')
const workspaceRoot = join(import.meta.dirname, '..')

test('every built-in message has an id, English text and a description, and the catalogue matches the source', async () => {
  const { readPackages } = await import('../packages/vertique-ui-build/index.mjs')
  const packages = readPackages(workspaceRoot, { scope: '@vertique', npmOnly: ['ui-testing'] })
  let total = 0
  for (const { slug, dir, npmOnly } of packages.values()) {
    const { messages, problems } = messageTools.collectMessages(dir)
    assert.deepEqual(problems, [], slug)
    const catalogue = messageTools.extractCatalogue(dir)
    assert.deepEqual(Object.keys(catalogue).sort(), [...messages.keys()].sort(), slug + ': extract and collect disagree')
    total += messages.size
    // Built-in messages ship precompiled: no English default is left as text in any emitted module, npm or Java.
    // A missing build is a failure, not a skip: build the foundation first.
    assert.ok(existsSync(join(dir, 'dist/index.js')), slug + ': build the foundation first (pnpm run build)')
    assert.deepEqual(messageTools.stringDefaults(join(dir, 'dist')), [], slug + ': text default in dist')
    if (!npmOnly) {
      assert.deepEqual(messageTools.stringDefaults(join(dir, 'dist-java')), [], slug + ': text default in the Java assets')
      if (messages.size) assert.ok(existsSync(join(dir, 'dist-java/META-INF/vertique-ui', slug, 'messages.en.json')), slug + ': English catalogue missing from the Java pack')
    }
  }
  assert.ok(total > 100, 'expected the built-in messages of every package')
})

test('the English fallback rejects defaults that need a runtime ICU engine', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ui-defaults-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(join(dir, 'src/main/ts'), { recursive: true })
  await writeFile(join(dir, 'src/main/ts/messages.ts'), `
    import { defineMessages } from '@vertique/ui-core'
    export const labels = defineMessages({
      rows: { id: 'x.rows', defaultMessage: '{n, plural, one {Row} other {Rows}}', description: 'Row count' }
    })`)
  assert.match(messageTools.collectMessages(dir).problems.join(' '), /unsupported English default for x.rows/)
})

test('the message check rejects a missing description, a duplicate id and an unknown placeholder', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ui-messages-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(join(dir, 'src/main/ts'), { recursive: true })
  await writeFile(join(dir, 'src/main/ts/a.ts'), `
    import { defineMessages } from '@vertique/ui-core'
    export const a = defineMessages({
      title: { id: 'x.title', defaultMessage: 'Title' },
      open: { id: 'x.open', defaultMessage: 'Open {count} for {name}', description: 'Open button' }
    })`)
  await writeFile(join(dir, 'src/main/ts/b.ts'), `
    import { defineMessages } from '@vertique/ui-core'
    export const b = defineMessages({
      open: { id: 'x.open', defaultMessage: 'Open {count}', description: 'Open button' }
    })`)
  const { messages, problems } = messageTools.collectMessages(dir)
  assert.equal(messages.size, 2)
  assert.ok(problems.some(problem => /x\.title needs a description/.test(problem)), problems.join('\n'))
  assert.ok(problems.some(problem => /x\.open is also declared/.test(problem)), problems.join('\n'))

  const english = { 'x.open': { defaultMessage: 'Open {count} for {name}' } }
  assert.deepEqual(messageTools.verifyTranslations(english, { fi: { 'x.open': 'Avaa {count} kohteelle {name}' } }), [])
  assert.ok(messageTools.verifyTranslations(english, { fi: { 'x.open': 'Avaa {count} ja {extra}' } }).length > 0)
  assert.ok(messageTools.verifyTranslations(english, { fi: { 'x.open': 'Avaa {count' } }).length > 0)
})

test('the build fails when an English default message would ship as text', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ui-build-text-default-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const { readPackages, buildPackages } = await installBuilder(root)
  const dir = await writeSample(root, {
    source: `
      export interface Locale { formatMessage(descriptor: { id: string; defaultMessage: string }): string }
      export const greet = (locale: Locale) => locale.formatMessage({ id: 'sample.hello', defaultMessage: 'Hello' })
    `,
    customElements: null,
  })
  const packages = readPackages(root, { scope: '@sample', npmOnly: [] })
  await assert.rejects(
    () => buildPackages({ root, packages, version, names: ['sample-ui'], elements: {} }),
    /defaultMessage is still text in .*index\.js/)
  assert.ok(existsSync(dir))
})

test('packed authoring helpers run without a framework installation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ui-authoring-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await installBuilder(root)
  const entry = join(root, 'authoring.mjs')
  await writeFile(entry, "export * from '@vertique/ui-build/authoring'")
  const { catalogueConfig, angularLinker, isVertiqueElement } = await import(pathToFileURL(entry))
  const config = catalogueConfig([root], ['../stories/*.stories.ts'])
  assert.deepEqual(config.stories, ['../stories/*.stories.ts'])
  assert.deepEqual(config.framework.options, {})
  assert.equal(isVertiqueElement('vertique-table'), true)
  assert.equal(isVertiqueElement('my-table'), false)
  const plugin = angularLinker(async (_, options) => ({ code: options.plugins[0] }), 'linked')
  assert.equal(await plugin.transform('ɵɵngDeclare', '/src/app.js'), undefined)
  assert.equal(await plugin.transform('ɵɵngDeclare', '/@angular/core/index.js'), 'linked')
})
