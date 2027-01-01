// Clean-consumer check: pack the seven default packages, optional i18n and the development helpers.
// Only the separate test project can resolve the helpers.
//
//   node tests/consumer.mjs
//
// The consumer has no path aliases, no workspace links and no copy of the sources. The only
// dependencies it is given are the shared `lit` runtime. Everything else a package needs must be inside
// its tarball, so a missing file, a mismatched pack or an unbundled library fails the build.
// Finally, the standalone hosts receive their own framework dependencies with the console removed.
// Outputs live in tests/target, including tarballs, consumer, native and frameworks.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import ts from 'typescript'
import { buildFrameworks, checkConsoleBindings } from './frameworks/build.mjs'
import { checkPortability } from '@vertique/ui-build/portability'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const target = join(here, 'target')
const packed = join(target, 'tarballs')
const output = join(target, 'consumer')
const SLUGS = ['core', 'components', 'design', 'time', 'forms', 'table', 'console', 'i18n', 'testing']
const VERSION = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version
const SCOPE = '@vertique/'

const failures = []
const check = (condition, message) => { if (!condition) failures.push(message) }
const run = (binary, args, cwd) => execFileSync(binary, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
const json = async path => JSON.parse(await readFile(path, 'utf8'))

/** Every file below a directory, as posix paths relative to it. */
async function files(dir, prefix = '') {
  const found = []
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = prefix ? prefix + '/' + entry.name : entry.name
    if (entry.isDirectory()) found.push(...await files(dir, path))
    else found.push(path)
  }
  return found
}

/** Module specifiers a built file imports, statically or lazily. */
function specifiers(source) {
  const found = new Set()
  const file = ts.createSourceFile('bundle.js', source, ts.ScriptTarget.Latest)
  function visit(node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) found.add(node.moduleSpecifier.text)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const target = node.arguments[0]
      if (target && ts.isStringLiteralLike(target)) found.add(target.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return [...found]
}

/** The targets an `exports` map points at, flattened. */
function exportTargets(value) {
  if (typeof value === 'string') return [value]
  if (value && typeof value === 'object') return Object.values(value).flatMap(exportTargets)
  return []
}

const scratch = await mkdtemp(join(tmpdir(), 'ui-clean-consumer-'))
const fixture = join(scratch, 'runtime')
try {
  // 1. Pack every package. Packing needs the built output: fail with the cause, not with a missing file.
  await rm(packed, { recursive: true, force: true })
  await mkdir(packed, { recursive: true })
  const modules = join(fixture, 'node_modules')
  const testing = join(scratch, 'testing')
  const manifests = new Map()
  for (const slug of SLUGS) {
    const dir = join(root, 'packages', 'vertique-ui-' + slug)
    if (!existsSync(join(dir, 'dist'))) throw new Error('Build the foundation first: packages/vertique-ui-' + slug + '/dist is missing')
    run('pnpm', ['pack', '--pack-destination', packed], dir)
    const tar = join(packed, 'vertique-ui-' + slug + '-' + VERSION + '.tgz')
    if (!existsSync(tar)) throw new Error('Expected pack ' + tar)
    const folder = ['testing','i18n'].includes(slug) ? join(scratch, 'inspect-' + slug) : join(modules, SCOPE + 'ui-' + slug)
    await mkdir(folder, { recursive: true })
    run('tar', ['-xzf', tar, '--strip-components', '1', '-C', folder])
    const listing = run('tar', ['-tzf', tar]).trim().split('\n').map(line => line.replace(/^package\//, ''))
    const manifest = await json(join(folder, 'package.json'))
    manifests.set(slug, { manifest, folder, listing })
  }

  // 2. Inspect each pack: one pinned set, resolved dependencies, only built output, every entry present.
  for (const [slug, { manifest, folder, listing }] of manifests) {
    const label = SCOPE + 'ui-' + slug
    check(manifest.name === label, label + ': unexpected name ' + manifest.name)
    check(manifest.version === VERSION, label + ': unexpected version ' + manifest.version)
    check(!JSON.stringify(manifest).includes('workspace:'), label + ': unresolved workspace token')
    const runtime = { ...manifest.dependencies, ...manifest.peerDependencies, ...manifest.optionalDependencies }
    check(!Object.keys(runtime).some(name => name === '@vertique/ui-i18n' || name.startsWith('@formatjs/') || name === 'intl-messageformat'),
      label + ': unexpected localization dependency')
    check(!('@vertique/ui-build' in runtime), label + ': ui-build must be a development dependency only')
    if (slug === 'design' || slug === 'components') {
      const expected = slug === 'design' ? ['@vertique/ui-core'] : ['@vertique/ui-core', '@vertique/ui-design']
      assert.deepEqual(Object.keys(runtime).sort(), expected, label + ': unexpected native runtime dependency')
    }
    if (slug === 'testing') {
      check(Object.keys(runtime).length === 1 && manifest.dependencies?.['@vertique/ui-design'] === VERSION,
        label + ': expected only the pinned ui-design dependency')
    } else {
      check(!('@vertique/ui-testing' in runtime), label + ': ui-testing must be a development dependency only')
    }
    for (const [name, range] of Object.entries(manifest.dependencies ?? {})) {
      if (name.startsWith(SCOPE)) check(range === VERSION, label + ': ' + name + ' is not pinned to the pack set (' + range + ')')
    }
    check(manifest.exports?.['.'], label + ': missing index export')
    for (const path of exportTargets(manifest.exports)) {
      check(listing.includes(path.replace(/^\.\//, '')), label + ': export target ' + path + ' is not in the pack')
    }
    const stray = listing.filter(path => path && !path.endsWith('/') &&
      !(path === 'package.json' || /^(README|LICENSE|NOTICE)(\.[a-z]+)?$/i.test(path) || path.startsWith('dist/')))
    check(stray.length === 0, label + ': files outside dist ' + stray.join(', '))
    check(!listing.some(path => /\.(test|spec)\.|\/src\//.test(path)), label + ': test or source files in the pack')

    // Every import in the shipped code must resolve inside the pack set: a relative file, the shared
    // Lit runtime, or an export of another foundation package. A library that was meant to be bundled
    // shows up here as an unresolved specifier.
    for (const file of listing.filter(path => path.startsWith('dist/') && path.endsWith('.js'))) {
      const source = await readFile(join(folder, file), 'utf8')
      for (const id of specifiers(source)) {
        if (id.startsWith('.')) {
          check(listing.includes(posix.join(posix.dirname(file), id)), label + ': ' + file + ' imports missing ' + id)
        } else if (id === 'lit' || id.startsWith('lit/')) {
          check(existsSync(join(root, 'node_modules/lit')), 'The shared lit runtime is not installed at the workspace root')
        } else if (id.startsWith(SCOPE + 'ui-')) {
          const [, owner, ...rest] = id.split('/')
          const sibling = manifests.get(owner.replace(/^ui-/, ''))
          const subpath = rest.length ? './' + rest.join('/') : '.'
          check(sibling && sibling.manifest.exports?.[subpath], label + ': ' + file + ' imports ' + id + ', which no pack exports')
          check(manifest.dependencies?.[SCOPE + owner], label + ': ' + file + ' imports ' + owner + ' without declaring it')
        } else if (!/^[a-z]+:/.test(id)) {
          check(false, label + ': ' + file + ' imports ' + id + ', which is not bundled and not a declared peer')
        }
      }
    }
    // Libraries bundled into dist have no business in a consumer's install: report any still listed.
    const listed = Object.keys(manifest.dependencies ?? {}).filter(name => name !== 'lit' && !name.startsWith(SCOPE))
    check(listed.length === 0, label + ': unexpected runtime dependencies ' + listed.join(', '))
  }
  const designManifest = manifests.get('design')?.manifest
  check(designManifest?.exports?.['./theme.css'], 'ui-design must export ./theme.css')
  check(manifests.get('core')?.manifest.exports?.['./transport'], 'ui-core must export ./transport')
  if (failures.length) throw new Error('Pack inspection failed:\n - ' + failures.join('\n - '))

  // 3. A server-side consumer: the transport compiles with no DOM types and runs with no DOM and no
  // Lit anywhere in the project.
  await writeFile(join(fixture, 'package.json'), '{"type":"module","private":true}')
  await mkdir(join(fixture, 'headless'), { recursive: true })
  await cp(join(here, 'consumer/headless.ts'), join(fixture, 'headless/headless.ts'))
  await writeFile(join(fixture, 'headless/tsconfig.json'), JSON.stringify({
    compilerOptions: {
      strict: true, lib: ['ES2022'], module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2022',
      types: [], outDir: '../headless-out', skipLibCheck: false, rootDir: '.',
    },
    files: ['headless.ts'],
  }))
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  run(process.execPath, [tsc, '-p', 'headless'], fixture)
  await writeFile(join(fixture, 'headless-out/package.json'), '{"type":"module"}')
  run(process.execPath, ['headless-out/headless.js'], fixture)
  check(!existsSync(join(modules, 'lit')), 'The headless step must run without lit installed')

  // The host chooses native DOM. Neither types nor runtime may rely on a rendering library.
  const native = join(fixture, 'native')
  await cp(join(here, 'consumer/native'), native, { recursive: true })
  checkPortability({
    root: fixture, strict: true,
    packages: ['@vertique/ui-core', '@vertique/ui-design', '@vertique/ui-components'],
    examples: { 'native/main.ts': ['@vertique/ui-core', '@vertique/ui-design', '@vertique/ui-components'] },
  })
  await build({
    root: native, configFile: false, logLevel: 'warn', base: './', publicDir: false,
    build: { outDir: join(target, 'native'), emptyOutDir: true, target: 'es2022' },
  })

  // 4. Compile the application and its field extension without the implementation runtime.
  await cp(join(here, 'consumer/app'), join(fixture, 'app'), { recursive: true })
  await cp(join(here, 'consumer/field-extension.ts'), join(fixture, 'app/field-extension.ts'))
  await writeFile(join(fixture, 'app/tsconfig.json'), JSON.stringify({
    compilerOptions: {
      strict: true, lib: ['ES2023', 'DOM', 'DOM.Iterable'], module: 'ESNext', moduleResolution: 'Bundler',
      target: 'ES2022', types: [], noEmit: true, verbatimModuleSyntax: true, isolatedModules: true,
      skipLibCheck: false, exactOptionalPropertyTypes: false,
    },
    include: ['*.ts'],
  }))
  // Surface declaration diagnostics directly, including failures in the type-only consumer fixtures.
  execFileSync(process.execPath, [tsc, '-p', 'app'], { cwd: fixture, stdio: 'inherit' })

  // A missing pack must fail the type check, not slip through: remove one and compile again.
  const held = join(modules, SCOPE + 'ui-table')
  const parked = join(fixture, 'parked-table')
  await cp(held, parked, { recursive: true })
  await rm(held, { recursive: true })
  let leaked = true
  try { run(process.execPath, [tsc, '-p', 'app'], fixture) } catch { leaked = false }
  check(!leaked, 'A consumer without ui-table still type-checked: a missing pack is not detected')
  await cp(parked, held, { recursive: true })

  // Exercise the runtime entries only after the standalone declaration checks.
  await symlink(join(root, 'node_modules/lit'), join(modules, 'lit'), 'dir')
  run(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    const registrations = []
    globalThis.customElements = { get() {}, define(name) { registrations.push(name) } }
    for (const entry of ['@vertique/ui-time/range', '@vertique/ui-time', '@vertique/ui-forms']) {
      await import(entry)
      assert.deepEqual(registrations, [], entry + ' must not register custom elements on import')
    }
  `], fixture)
  const buildHost = (logLevel = 'warn') => build({
    root: join(fixture, 'app'), configFile: false, logLevel, base: './', publicDir: false,
    build: {
      target: 'es2022', outDir: output, emptyOutDir: true, assetsInlineLimit: 0, sourcemap: false,
      // The page carries its own scripts and styles as files only: nothing inline for a strict policy to refuse.
      modulePreload: { polyfill: false },
    },
  })
  // Check that the *actual* resolver refuses an undeclared package in a packed entry.
  const entry = join(modules, SCOPE + 'ui-core', 'dist/index.js')
  const original = await readFile(entry, 'utf8')
  const restricted = '@vertique' + '-restricted/adapter'
  await writeFile(entry, 'import "' + restricted + '"\n' + original)
  let rejected = false
  try { await buildHost('silent') } catch (error) {
    if (!String(error).includes(restricted)) throw error
    rejected = true
  } finally { await writeFile(entry, original) }
  check(rejected, 'An undeclared package resolved from a packed entry')
  await buildHost()
  const built = await files(output)
  const page = await readFile(join(output, 'index.html'), 'utf8')
  check(!/<script(?![^>]*\ssrc=)[^>]*>[^<]/i.test(page) && !/<style/i.test(page), 'The built page contains an inline script or style')
  check(!built.some(file => file.endsWith('.map')), 'The built host ships source maps')
  const bundled = (await Promise.all(built.filter(file => file.endsWith('.js'))
    .map(file => readFile(join(output, file), 'utf8')))).join('\n')
  check(specifiers(bundled).every(id => id.startsWith('.')), 'The built host still has a bare import to resolve in the browser')
  check(!/\beval\s*\(|new Function\s*\(/.test(bundled), 'The built host uses eval or new Function, which a strict policy refuses')

  // 5. Install the documented development setup outside the runtime consumer's resolution tree.
  await mkdir(testing)
  const readme = await readFile(join(manifests.get('testing').folder, 'README.md'), 'utf8')
  const setup = JSON.parse(readme.match(/```json\n([\s\S]*?)\n```/)[1])
  for (const slug of ['core', 'design', 'testing']) {
    const file = 'vertique-ui-' + slug + '-' + VERSION + '.tgz'
    await cp(join(packed, file), join(testing, file))
  }
  await writeFile(join(testing, 'package.json'), JSON.stringify({ ...setup, type: 'module', private: true }))
  run('pnpm', ['install', '--ignore-scripts', '--prefer-offline'], testing)
  check(!(await readFile(join(testing, 'pnpm-lock.yaml'), 'utf8')).includes('@vertique/ui-build'),
    'Installing ui-testing also installed ui-build')
  await cp(join(here, 'consumer/testing.ts'), join(testing, 'testing.ts'))
  await writeFile(join(testing, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, module: 'NodeNext', target: 'ES2022', types: [] },
    files: ['testing.ts'],
  }))
  run(process.execPath, [tsc, '-p', '.'], testing)
  run(process.execPath, ['testing.js'], testing)
  if (failures.length) throw new Error('Consumer build failed:\n - ' + failures.join('\n - '))
  assert.ok(!existsSync(join(modules, '@vertique/ui-i18n')))
  await cp(manifests.get('i18n').folder, join(modules, '@vertique/ui-i18n'), { recursive: true })
  run(process.execPath, ['--input-type=module', '-e', `
    import {createLocaleContext} from '@vertique/ui-i18n'
    const locale = createLocaleContext({languages:['fi'], overrides:{fi:{'shop.title':'Kauppa'}}})
    if (locale.formatMessage({id:'shop.title', defaultMessage:'Shop'}) !== 'Kauppa') throw Error('Missing translation')
    locale.dispose()
  `], fixture)
  // Combine the declarations only after the standalone application and helper installs have passed.
  await cp(manifests.get('testing').folder, join(modules, '@vertique/ui-testing'), { recursive: true })
  const audit = {
    root: fixture,
    packages: Array.from(manifests.values(), ({ manifest }) => manifest.name),
    examples: { 'app/field-extension.ts': ['@vertique/ui-forms'] },
    strict: true,
  }
  checkPortability(audit)

  // This type is valid with the installed runtime. Only a public dependency check should reject it.
  const columns = join(modules, '@vertique/ui-table/dist/table-state.d.ts')
  const clean = await readFile(columns, 'utf8')
  const seeded = clean.replace('export interface TableColumn {', '$&\n    readonly vendorColumn?: import("lit").TemplateResult;')
  assert.notEqual(seeded, clean, 'The column mutation must reach the packed interface')
  try {
    await writeFile(columns, seeded)
    assert.throws(() => checkPortability(audit), /@vertique\/ui-table -> lit /)
  } finally {
    await writeFile(columns, clean)
  }
  await checkConsoleBindings(fixture)
  // A standalone example cannot accidentally depend on the shell, even through a type import.
  await rm(manifests.get('console').folder, { recursive: true })
  await buildFrameworks(fixture, join(target, 'frameworks'))
  console.log('Verified', SLUGS.length, 'packs; built', built.length, 'host files in', output)
} finally {
  await rm(scratch, { recursive: true, force: true })
}
