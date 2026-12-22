import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function markdown(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === 'dist' || name === 'storybook-static' || name === 'target') return []
    if (statSync(path).isDirectory()) return markdown(path)
    return name.endsWith('.md') ? [path] : []
  })
}

const files = [
  join(root, 'README.md'),
  join(root, 'CONTRIBUTING.md'),
  join(root, 'SECURITY.md'),
  ...markdown(join(root, 'docs')),
  join(root, 'catalogue/README.md'),
  join(root, 'examples/standalone/README.md')
]

describe('the documentation', () => {
  it('links only to files that exist', () => {
    const broken: string[] = []
    for (const file of files) {
      for (const match of readFileSync(file, 'utf8').matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
        const target = match[1] as string
        if (/^[a-z]+:/.test(target)) continue
        if (!existsSync(resolve(dirname(file), target))) broken.push(`${file.slice(root.length + 1)} → ${target}`)
      }
    }
    expect(broken).toEqual([])
  })

  it('shows the Ember rule exactly as the example ships it', () => {
    const source = readFileSync(join(root, 'examples/standalone/src/theme-ember.css'), 'utf8')
    const css = source.slice(source.indexOf("\n[data-brand='ember'] {") + 1).trim()
    const guide = readFileSync(join(root, 'docs/use/5-theme-and-brand.md'), 'utf8')
    expect(guide).toContain(css)
  })
})
