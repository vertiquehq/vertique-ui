// Operate only on tarballs tied to the reviewed candidate. Never approve a stage.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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
const names = ['core', 'i18n', 'design', 'components', 'forms', 'table', 'console', 'testing', 'build']
if (only) assert.ok(names.includes(only))
const packages = names.map(name => {
  const path = 'npm/vertique-ui-' + name + '-' + version + '.tgz'
  const archive = resolve(directory, path)
  assert.equal(sha(readFileSync(archive)), files[path], path)
  const pkg = JSON.parse(execFileSync('tar', ['-xOzf', archive, 'package/package.json']))
  assert.equal(pkg.name, scope + '/ui-' + name)
  assert.equal(pkg.version, version)
  assert.equal(pkg.publishConfig.access, 'public')
  assert.ok(!pkg.private && !pkg.scripts)
  return { name, archive, path }
})
if (mode === 'stage' && !process.env.GITHUB_ACTIONS) {
  const repository = 'repos/vertiquehq/vertique-ui'
  const api = path => JSON.parse(execFileSync('gh', ['api', path]))
  assert.equal(api(repository).visibility, 'public', 'Staging a new name creates a public placeholder')
  assert.equal(api(repository + '/commits/main').sha, commit, 'Use the approved main commit')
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
  execFileSync('npm', ['stage', 'publish', archive, '--access=public', '--ignore-scripts',
    '--registry=https://registry.npmjs.org/', ...flags], { stdio: 'inherit' })
}
