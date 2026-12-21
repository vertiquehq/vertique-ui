import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colorTokens } from '@vertique/ui-design'
import { failures, withOverrides } from '@vertique/ui-testing/palette'

// The Ember theme sets only some tokens. Parse them from the stylesheet the page loads, take the rest from
// the packaged defaults, and check the documented pairs in both modes.
const css = readFileSync(new URL('./theme-ember.css', import.meta.url), 'utf8')
const pairs = new Map<string, readonly [string, string]>()
for (const match of css.matchAll(/--vq-theme-([a-z-]+):\s*light-dark\(\s*(#[0-9a-fA-F]{6})\s*,\s*(#[0-9a-fA-F]{6})\s*\)/g)) {
  pairs.set(match[1] as string, [match[2] as string, match[3] as string])
}

describe('the Ember theme', () => {
  it('overrides tokens that exist', () => {
    for (const name of pairs.keys()) {
      if (name === 'radius' || name === 'display') continue
      expect(Object.keys(colorTokens), name).toContain(name)
    }
  })

  it('keeps text and indicators readable in light and dark modes', () => {
    expect(pairs.has('primary')).toBe(true)
    expect(failures(withOverrides(Object.fromEntries(pairs)))).toEqual([])
  })
})
