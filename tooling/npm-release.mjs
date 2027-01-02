// Operate only on tarballs tied to the reviewed candidate. Never approve a stage.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const [mode, directory, commit, digest, only] = process.argv.slice(2)
assert.ok(['rehearse', 'stage', 'verify'].includes(mode))
const sha = data => createHash('sha256').update(data).digest('hex')
const bytes = readFileSync(resolve(directory, 'candidate.json'))
assert.equal(sha(bytes), digest, 'Check the digest against the successful Foundation run')
const candidate = JSON.parse(bytes)
assert.match(commit, /^[a-f0-9]{40}$/)
assert.equal(candidate.commit, commit)
const { version, files } = candidate
assert.match(version, /^\d+\.\d+\.\d+$/)
const scope = '@vertique'
const names = ['core', 'i18n', 'design', 'components']
if (!version.startsWith('0.1.')) names.push('time')
names.push('forms', 'table', 'console', 'testing', 'build')
if (only) assert.ok(names.includes(only))
const packages = names.map(name => {
  const path = 'npm/vertique-ui-' + name + '-' + version + '.tgz'
  const archive = resolve(directory, path)
  assert.equal(sha(readFileSync(archive)), files[path], path)
  const pkg = JSON.parse(execFileSync('/usr/bin/tar', ['-xOzf', archive, 'package/package.json']))
  assert.equal(pkg.name, scope + '/ui-' + name)
  assert.equal(pkg.version, version)
  assert.equal(pkg.publishConfig.access, 'public')
  assert.ok(!pkg.private && !pkg.scripts)
  return { name, archive, path }
})
if (mode === 'stage' && !process.env.GITHUB_ACTIONS) {
  const repository = 'https://api.github.com/repos/vertiquehq/vertique-ui'
  const api = async url => {
    const response = await fetch(url, { redirect: 'error' })
    assert.equal(response.status, 200, 'Cannot verify public repository at ' + url)
    return response.json()
  }
  assert.equal((await api(repository)).visibility, 'public', 'Staging a new name creates a public placeholder')
  assert.equal((await api(repository + '/commits/main')).sha, commit, 'Use the approved main commit')
}
for (const { name, archive, path } of packages) {
  if (only && name !== only) continue
  if (mode === 'verify') {
    const url = 'https://registry.npmjs.org/' + scope + '/ui-' + name + '/-/' + 'ui-' + name + '-' + version + '.tgz'
    const response = await fetch(url)
    assert.equal(response.status, 200, url)
    assert.equal(sha(new Uint8Array(await response.arrayBuffer())), files[path], path)
    continue
  }
  const flags = mode === 'rehearse' ? ['--dry-run', '--offline'] : []
  if (mode === 'stage' && process.env.GITHUB_ACTIONS) flags.push('--provenance')
  // Use the npm CLI installed alongside the running Node distribution.
  const npm = resolve(dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js')
  execFileSync(process.execPath, [npm, 'stage', 'publish', archive, '--access=public', '--ignore-scripts',
    '--registry=https://registry.npmjs.org/', ...flags], { stdio: 'inherit' })
}
