import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const json = path => JSON.parse(readFileSync(path, 'utf8'))

// Use the checked-in source entry map for compilation and consumer contract checks.
export function readPackages(root, { scope, npmOnly = [] }) {
  const { compilerOptions } = json(resolve(root, 'tsconfig.json'))
  const packages = new Map()
  for (const [specifier, [path]] of Object.entries(compilerOptions.paths)) {
    const parts = specifier.split('/')
    if (parts[0] !== scope || parts.length < 2 || parts.length > 3) throw new Error('Unpublished source entry: ' + specifier)
    const [, slug, entry = 'index'] = parts
    const dir = resolve(root, path, '../../../..')
    const pkg = json(resolve(dir, 'package.json'))
    if (pkg.name !== scope + '/' + slug || !pkg.exports?.[entry === 'index' ? '.' : './' + entry]) {
      throw new Error('Unpublished source entry: ' + specifier)
    }
    if (!packages.has(slug)) packages.set(slug, { slug, dir, pkg, entries: {}, npmOnly: npmOnly.includes(slug) })
    packages.get(slug).entries[entry] = resolve(root, path)
  }
  for (const slug of npmOnly) if (!packages.has(slug)) throw new Error('Unknown npm-only package ' + slug)
  return packages
}
