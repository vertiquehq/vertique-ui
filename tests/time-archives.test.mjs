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

test('original notice in both packs', async () => {
  const original = await readFile(join(directory, 'NOTICE'))
  assert.equal(createHash('sha256').update(original).digest('hex'), digest)
  const npm = execFileSync('tar', ['-xOzf', join(root, 'target/npm', base + '.tgz'), 'package/NOTICE'])
  const jar = execFileSync('unzip', ['-p', join(directory, 'target', base + '.jar'), 'META-INF/NOTICE'])
  assert.deepEqual(npm, original, 'npm NOTICE')
  assert.deepEqual(jar, original, 'JAR NOTICE')
})
