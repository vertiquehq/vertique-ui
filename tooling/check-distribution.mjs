// A mechanical check before the human disclosure review. Nothing is uploaded here.
import { execFileSync } from 'node:child_process'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { packages, root } from './packages.mjs'

const builder = JSON.parse(await readFile(join(root, 'packages/vertique-ui-build/package.json'), 'utf8'))
const names = new Set(['@vertique/ui-build', ...Array.from(packages.values(), ({ pkg }) => pkg.name)])
const runtime = new Set(['lit', '@formatjs/intl'])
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
  for (const id of Object.keys(pkg.dependencies ?? {})) {
    if (!runtime.has(id)) throw Error('Unexpected runtime dependency in ' + pkg.name + ': ' + id)
  }
  const base = 'vertique-' + slug + '-' + pkg.version
  const jar = join(dir, 'target', base + '.jar')
  const archive = join(root, 'tests/target/tarballs', base + '.tgz')
  if (!npmOnly) scan(jar, command('unzip', ['-p', jar]))
  scan(archive, command('tar', ['-xOzf', archive]))
  if (slug === 'ui-core') scan('test support', command('unzip', ['-p', join(dir, 'target', base + '-tests.jar')]))
}
const builderArchive = join(root, 'tests/target/tarballs', 'vertique-ui-build-' + builder.version + '.tgz')
scan(builderArchive, command('tar', ['-xOzf', builderArchive]))
await inspect('catalogue/storybook-static')
await inspect('examples/standalone/dist')
console.log('Checked source, npm and Java archives, catalogue and example. Negative control rejected.')
