import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const json = path => JSON.parse(readFileSync(path, 'utf8'))
const { compilerOptions } = json(resolve(root, 'tsconfig.json'))

// Use the checked-in source entry map for compilation and consumer contract checks.
export const packages = new Map()
for (const [specifier, [path]] of Object.entries(compilerOptions.paths)) {
  const [, slug, entry = 'index'] = specifier.split('/')
  const dir = resolve(root, path, '../../../..')
  const pkg = json(resolve(dir, 'package.json'))
  if (pkg.name !== '@vertique/' + slug || !pkg.exports[entry === 'index' ? '.' : './' + entry]) {
    throw new Error('Unpublished source entry: ' + specifier)
  }
  if (!packages.has(slug)) packages.set(slug, { slug, dir, pkg, entries: {}, npmOnly: slug === 'ui-testing' })
  packages.get(slug).entries[entry] = resolve(root, path)
}
