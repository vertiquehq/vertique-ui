// Prepare only. No registry access, credentials or changes to workspace manifests.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' }).trim()
const read = file => readFileSync(file, 'utf8')
const { version } = JSON.parse(read('package.json'))
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
const commit = run('git', 'rev-parse', 'HEAD')
const output = resolve('target/release')
const scratch = mkdtempSync(join(tmpdir(), 'ui-release-'))
const runtime = ['core', 'i18n', 'design', 'components', 'time', 'forms', 'table', 'console']
const files = {}
function record(path) {
  const data = readFileSync(join(output, path))
  assert.ok(data.length)
  files[path] = createHash('sha256').update(data).digest('hex')
}

function pack(id) {
  const base = id + '-' + version
  const dir = join(scratch, id)
  mkdirSync(dir)
  run('tar', '-xzf', 'tests/target/tarballs/' + base + '.tgz', '-C', dir)
  const folder = join(dir, 'package')
  const manifest = join(folder, 'package.json')
  const pkg = JSON.parse(read(manifest))
  assert.equal(pkg.name, id.replace('vertique-', '@vertique/'))
  assert.equal(pkg.version, version)
  assert.equal(pkg.license, 'MIT')
  assert.equal(read(join(folder, 'LICENSE')), read('LICENSE'))
  assert.equal(pkg.private, true)
  assert.ok(!pkg.scripts && !pkg.publishConfig)
  for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
    if (name.startsWith('@vertique/')) assert.equal(range, version)
  }
  delete pkg.private
  pkg.repository = { type: 'git', url: 'git+https://github.com/vertiquehq/vertique-ui.git', directory: 'packages/' + id }
  pkg.publishConfig = { access: 'public' }
  writeFileSync(manifest, JSON.stringify(pkg, null, 2) + '\n')
  // Repack the tested files verbatim, without a second package-manager file selection.
  const path = 'npm/' + base + '.tgz'
  run('tar', '-czf', join(output, path), '-C', dir, 'package')
  record(path)
}

function maven(id) {
  const parent = id === 'vertique-ui-parent'
  const dir = parent ? '.' : 'packages/' + id
  const pom = read(dir + '/pom.xml')
  assert.equal(pom.match(/<version>([^<]+)<\/version>/)?.[1], version)
  assert.ok(pom.includes('<artifactId>' + id + '</artifactId>'))
  const group = 'dev.vertique.ui'
  assert.equal(pom.match(/<groupId>([^<]+)<\/groupId>/)?.[1], group, id)
  const path = 'maven/' + group.replaceAll('.', '/') + '/' + id + '/' + version
  mkdirSync(join(output, path), { recursive: true })
  const base = id + '-' + version
  const prefix = path + '/' + base
  copyFileSync(dir + '/pom.xml', join(output, prefix + '.pom'))
  record(prefix + '.pom')
  if (parent) return
  const core = id === 'vertique-ui-core'
  for (const suffix of core ? ['.jar', '-tests.jar'] : ['.jar']) {
    copyFileSync(dir + '/target/' + base + suffix, join(output, prefix + suffix))
    record(prefix + suffix)
  }
  const main = dir + '/src/main'
  const docs = join(scratch, id, 'api')
  mkdirSync(docs)
  if (core) run('javadoc', '-quiet', '-notimestamp', '-Xdoclint:all,-missing', '-d', docs, '-sourcepath', main + '/java', 'dev.vertique.ui')
  copyFileSync(main + '/resources/META-INF/vertique/module.md', join(docs, 'module.md'))
  if (!core) writeFileSync(join(docs, 'index.html'), '<!doctype html><title>' + id + '</title><a href="module.md">Browser module reference</a>')
  for (const [classifier, source] of [['sources', main], ['javadoc', docs]]) {
    const file = prefix + '-' + classifier + '.jar'
    run('jar', '--create', '--file', join(output, file), 'LICENSE', '-C', source, '.')
    record(file)
  }
}

try {
  rmSync(output, { recursive: true, force: true })
  mkdirSync(join(output, 'npm'), { recursive: true })
  for (const name of [...runtime, 'testing', 'build']) pack('vertique-ui-' + name)
  for (const name of ['parent', ...runtime]) maven('vertique-ui-' + name)
  const manifest = JSON.stringify({ commit, version, files }, null, 2) + '\n'
  writeFileSync(join(output, 'candidate.json'), manifest)
  console.log(version, commit, 'candidate.json SHA-256', createHash('sha256').update(manifest).digest('hex'))
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
