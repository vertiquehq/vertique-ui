// A mechanical check before the human disclosure review. Nothing is uploaded here.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { packages, root } from './packages.mjs'

const builder = JSON.parse(await readFile(join(root, 'packages/vertique-ui-build/package.json'), 'utf8'))
assert.equal(packages.size + 1, 10, 'Expected the complete foundation including build and testing')
const names = new Set(['@vertique/ui-build', ...Array.from(packages.values(), ({ pkg }) => pkg.name)])
const runtime = new Set(['lit'])
for (const { pkg, npmOnly } of packages.values()) if (!npmOnly) runtime.add(pkg.name)
const scan = (name, source) => {
  for (const match of source.matchAll(/@vertique[\w-]*\/[\w-]+/g)) {
    if (!names.has(match[0]) && !['@vertique/catalogue', '@vertique/example'].includes(match[0])) {
      throw new Error('Unapproved package in ' + name + ': ' + match[0])
    }
  }
  if (/dev\.vertique\.enterprise|github\.com\/vertiquehq\/vertique-(?:dev|enterprise)\b|(?:\/Users\/|\/private\/tmp\/)|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(source)) {
    throw new Error('Review restricted content in ' + name)
  }
}
function command(binary, args) {
  return execFileSync(binary, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}
const license = await readFile(join(root, 'LICENSE'), 'utf8')
assert.ok(license.startsWith('MIT License\n') && license.includes('Permission is hereby granted'), 'Expected the MIT license')
const parent = await readFile(join(root, 'pom.xml'), 'utf8')
assert.match(parent, /<licenses>\s*<license>\s*<name>MIT<\/name>/)
const bundled = new Set(['ui-core', 'ui-design', 'ui-table', 'ui-time', 'ui-i18n'])

const forbiddenTimeModule = /(?:temporal-polyfill|@js-temporal\/polyfill|\batomico\b|\bcally\b)/i
function checkTimeCode(name, source) {
  assert.doesNotMatch(source, forbiddenTimeModule, name + ': time provider or calendar runtime')
}
assert.throws(() => checkTimeCode('negative control', 'import("temporal-polyfill/implementation")'), /time provider/)

function checkArchive(path, notice) {
  const npm = path.endsWith('.tgz')
  const entry = name => npm
    ? command('tar', ['-xOzf', path, 'package/' + name])
    : command('unzip', ['-p', path, 'META-INF/' + name])
  if (npm) assert.equal(JSON.parse(entry('package.json')).license, 'MIT', path)
  assert.equal(entry('LICENSE'), license, path + ': missing or stale MIT license')
  if (notice) assert.equal(entry('NOTICE'), notice, path + ': missing or stale third-party notice')
  if (/vertique-ui-(time|forms)-/.test(path)) {
    const files = npm ? command('tar', ['-tzf', path]) : command('unzip', ['-Z1', path])
    for (const file of files.split('\n').filter(name => name.endsWith('.js'))) {
      checkTimeCode(file, npm ? command('tar', ['-xOzf', path, file]) : command('unzip', ['-p', path, file]))
    }
  }
  scan(path, npm ? command('tar', ['-xOzf', path]) : command('unzip', ['-p', path]))
}

async function inspect(dir) {
  const files = await readdir(join(root, dir), { recursive: true, withFileTypes: true })
  if (!files.some(f => f.isFile())) throw Error('Empty build: ' + dir)
  for (const entry of files) {
    if (!entry.isFile()) continue
    const path = join(entry.parentPath, entry.name)
    scan(path, await readFile(path, 'utf8'))
  }
}

// Inject a synthetic private import into the same scanner used on the built products.
let refused = false
try { scan('negative control', "import '@vertique" + "-restricted/adapter'") } catch { refused = true }
if (!refused) throw Error('The restricted import control passed unexpectedly')
for (const path of command('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(Boolean)) {
  scan(path, await readFile(join(root, path), 'utf8'))
}
for (const { pkg, dir, slug, npmOnly } of packages.values()) {
  assert.equal(pkg.version, builder.version, slug + ': inconsistent release version')
  for (const id of Object.keys(pkg.dependencies ?? {})) {
    if (!runtime.has(id)) throw Error('Unexpected runtime dependency in ' + pkg.name + ': ' + id)
  }
  const base = 'vertique-' + slug + '-' + pkg.version
  const jar = join(dir, 'target', base + '.jar')
  const archive = join(root, 'tests/target/tarballs', base + '.tgz')
  const notice = bundled.has(slug) ? await readFile(join(dir, 'NOTICE'), 'utf8') : undefined
  if (bundled.has(slug)) assert.ok(notice.trim(), slug + ': empty notice')
  if (!npmOnly) checkArchive(jar, notice)
  checkArchive(archive, notice)
  if (slug === 'ui-core') checkArchive(join(dir, 'target', base + '-tests.jar'))
}
checkArchive(join(root, 'tests/target/tarballs', 'vertique-ui-build-' + builder.version + '.tgz'))
await inspect('catalogue/storybook-static')
await inspect('examples/standalone/dist')
console.log('Checked source, npm and Java archives, catalogue and example. Negative control rejected.')
