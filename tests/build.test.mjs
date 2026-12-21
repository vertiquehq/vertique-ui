import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const packed = join(import.meta.dirname, 'target/tarballs')
const archive = 'vertique-ui-build-0.1.0.tgz'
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
  assert.equal(pkg.version, '0.1.0')
  assert.deepEqual(pkg.dependencies, { typescript: '6.0.3', vite: '8.4.4' })
  assert.deepEqual({ ...pkg.peerDependencies, ...pkg.optionalDependencies }, {})

  // Resolve the public entry from the isolated project, outside the workspace.
  const entry = join(root, 'build.mjs')
  await writeFile(entry, "export { readPackages, buildPackages } from '@vertique/ui-build'\nexport { checkPortability } from '@vertique/ui-build/portability'")
  return import(pathToFileURL(entry))
}

async function writeSample(root) {
  const dir = join(root, 'packages/sample-ui')
  await mkdir(join(dir, 'src/main/ts'), { recursive: true })
  await writeFile(join(root, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, noEmit: true,
      paths: { '@sample/sample-ui': ['./packages/sample-ui/src/main/ts/index.ts'] },
    },
  }))
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    name: '@sample/sample-ui', version: '0.1.0', type: 'module',
    exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' } },
    customElements: 'dist/custom-elements.json',
  }))
  await writeFile(join(dir, 'src/main/ts/index.ts'), `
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
    root, packages, version: '0.1.0', elements: { 'sample-ui': { 'sample-item': 'index' } }, names: ['sample-ui'],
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

  const assets = join(dir, 'dist-java/META-INF/vertique-ui/sample-ui')
  const bytes = await readFile(join(assets, 'index.js'))
  assert.deepEqual(bytes, await readFile(entry))
  const lines = (await readFile(join(assets, 'manifest.properties'), 'utf8')).trim().split('\n')
  assert.deepEqual(Object.fromEntries(lines.map(line => line.split('='))), {
    format: '1', name: 'sample-ui', version: '0.1.0', coreMajor: '0',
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
    root, packages, version: '0.1.0', elements: { 'sample-ui': { 'sample-item': 'index' } },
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
    ['@vertique/ui-core', '^0.1.0', /Unpinned/],
    ['@vertique/ui-build', '0.1.0', /Development tool/],
    ['@vertique/ui-testing', '0.1.0', /Development tool/],
  ]) {
    sample.pkg.dependencies = { [id]: range }
    await assert.rejects(() => buildPackages(options), error)
  }
})
