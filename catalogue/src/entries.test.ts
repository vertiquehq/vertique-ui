import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ENTRIES } from './entries.js'

const packages = new URL('../../packages/', import.meta.url)

/** `@vertique/ui-core` and `@vertique/ui-core/transport` for every key of the export map, in the order declared. */
function exported(): string[] {
  const names: string[] = []
  for (const slug of ['core', 'i18n', 'design', 'components', 'time', 'forms', 'table', 'console']) {
    const pkg = JSON.parse(readFileSync(new URL(`vertique-ui-${slug}/package.json`, packages), 'utf8')) as { name: string; exports: Record<string, unknown> }
    for (const key of Object.keys(pkg.exports)) names.push(key === '.' ? pkg.name : `${pkg.name}/${key.slice(2)}`)
  }
  return names
}

describe('the catalogue inventory', () => {
  it('lists exactly the entries the packages export', () => {
    expect(ENTRIES.map(entry => entry.specifier).sort()).toEqual(exported().sort())
  })
})
