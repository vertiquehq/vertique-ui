import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'

const root = join(import.meta.dirname, '..')
const directory = join(root, 'packages/vertique-ui-time')
const { version } = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'))
const base = `vertique-ui-time-${version}`
// Pin the original Cally license independently of the copy in the source package.
const digest = 'c48fd407090d6d752b0370d39db55bd750e6dfc678ee252d4c906bddf54132eb'

test('the time tarball carries the complete Cally notice', () => {
  const archive = join(root, 'target/npm', base + '.tgz')
  const notice = execFileSync('tar', ['-xOzf', archive, 'package/NOTICE'])
  assert.equal(createHash('sha256').update(notice).digest('hex'), digest)
})

test('the time JAR carries the complete Cally notice', () => {
  const archive = join(directory, 'target', base + '.jar')
  const notice = execFileSync('unzip', ['-p', archive, 'META-INF/NOTICE'])
  assert.equal(createHash('sha256').update(notice).digest('hex'), digest)
})
