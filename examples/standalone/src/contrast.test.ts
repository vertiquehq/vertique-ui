import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { colorTokens, contrast } from '@vertique/ui-design'
import type { ColorToken } from '@vertique/ui-design'

// The Ember theme sets only some tokens. Parse them from the stylesheet the page loads, take the rest from
// the packaged defaults, and check the documented pairs in both modes.
const css = readFileSync(new URL('./theme-ember.css', import.meta.url), 'utf8')
const pairs = new Map<string, readonly [string, string]>()
for (const match of css.matchAll(/--vq-theme-([a-z-]+):\s*light-dark\(\s*(#[0-9a-fA-F]{6})\s*,\s*(#[0-9a-fA-F]{6})\s*\)/g)) {
  pairs.set(match[1] as string, [match[2] as string, match[3] as string])
}
const color = (name: ColorToken, mode: 0 | 1): string => (pairs.get(name) ?? colorTokens[name])[mode]

const NEEDS: readonly { fg: ColorToken; bg: ColorToken; ratio: number }[] = [
  ...(['bg', 'panel', 'soft', 'accent-soft'] as const).flatMap((bg) => [
    { fg: 'ink' as const, bg, ratio: 4.5 },
    { fg: 'muted' as const, bg, ratio: 4.5 },
    { fg: 'accent' as const, bg, ratio: 4.5 },
    { fg: 'line-strong' as const, bg, ratio: 3 },
    { fg: 'focus' as const, bg, ratio: 3 }
  ]),
  ...(['bg', 'panel', 'soft'] as const).map((bg) => ({ fg: 'primary' as const, bg, ratio: 4.5 })),
  { fg: 'on-primary', bg: 'primary', ratio: 4.5 }
]

describe('the Ember theme', () => {
  it('overrides tokens that exist', () => {
    for (const name of pairs.keys()) {
      if (name === 'radius' || name === 'display') continue
      expect(Object.keys(colorTokens), name).toContain(name)
    }
  })

  for (const [mode, label] of [[0, 'light'], [1, 'dark']] as const) {
    it(`keeps the documented contrast in ${label} mode`, () => {
      for (const { fg, bg, ratio } of NEEDS) {
        expect(contrast(color(fg, mode), color(bg, mode)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(ratio)
      }
    })
  }
})
