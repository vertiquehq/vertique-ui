import { describe, expect, it } from 'vitest'
import { colorTokens, contrast } from '@vertique/ui-design'
import { TEXT } from '../../../../vertique-ui-design/src/test/ts/palette-contract.js'
import { consoleStyles } from '../../main/ts/console-styles.js'

const css = consoleStyles.cssText

/** sRGB mix of two #rrggbb colors, as `color-mix(in srgb, a p%, b)` computes it. */
function mix(a: string, b: string, share: number): string {
  const channel = (offset: number): string =>
    Math.round(Number.parseInt(a.slice(offset, offset + 2), 16) * share + Number.parseInt(b.slice(offset, offset + 2), 16) * (1 - share))
      .toString(16).padStart(2, '0')
  return `#${channel(1)}${channel(3)}${channel(5)}`
}

describe('console stylesheet', () => {
  it('reads every color and font from the theme tokens, with no fallback copy', () => {
    expect(css).not.toMatch(/var\(--vq-(bg|panel|soft|ink|muted|line|line-strong|accent|primary|on-primary|focus|danger|font|mono|display),/)
    // Only the black and white that the brand mark mixes with are literal colors.
    expect(css).not.toMatch(/#(?!000\b|fff\b)[0-9a-f]{3,8}\b/i)
    expect(css).not.toMatch(/rgba\(/)
  })

  it('names no serif or system font family of its own', () => {
    expect(css).not.toMatch(/(?<!sans-)serif|Georgia|Iowan|Palatino|Times|ui-sans-serif|system-ui|ui-monospace/)
    expect(css).toContain('var(--vq-display)')
  })

  it('builds the rail from the tokens and keeps the two rail hooks', () => {
    expect(css).toContain('--_rail-bg: var(--vq-console-rail-bg, var(--vq-panel))')
    expect(css).toContain('--_rail-ink: var(--vq-console-rail-ink, var(--vq-ink))')
    expect(css).toContain('--vq-console-height')
  })

  it('draws the brand mark from the primary token', () => {
    expect(css).toMatch(/\.mark \.left \{ fill: var\(--vq-primary\)/)
    expect(css).toMatch(/\.mark \.middle \{ fill: color-mix\(in srgb, var\(--vq-primary\) \d+%, #000\)/)
    expect(css).toMatch(/\.mark \.right \{ fill: color-mix\(in srgb, var\(--vq-primary\) \d+%, #fff\)/)
  })

  it('uses a neutral scrim for both modal surfaces', () => {
    expect(css).not.toContain('12, 28, 26')
    expect(css).toContain('dialog::backdrop { background: rgb(10 13 16 / 58%); }')
    expect(css).toMatch(/\.scrim \{[^}]*background: rgb\(10 13 16 \/ 58%\)/)
  })
})

describe.each([
  ['light', 0],
  ['dark', 1],
] as const)('default rail in %s mode', (_mode, scheme) => {
  const ink = colorTokens.ink[scheme]
  const rail = colorTokens.panel[scheme]
  const muted = mix(ink, rail, 0.74)
  const hover = mix(ink, rail, 0.08)
  const active = mix(ink, rail, 0.14)

  it('keeps the derived mixes used by the stylesheet', () => {
    expect(css).toContain('--_rail-muted: color-mix(in srgb, var(--_rail-ink) 74%, var(--_rail-bg))')
    expect(css).toContain('--_rail-hover: color-mix(in srgb, var(--_rail-ink) 8%, var(--_rail-bg))')
    expect(css).toContain('--_rail-active: color-mix(in srgb, var(--_rail-ink) 14%, var(--_rail-bg))')
  })

  it.each([
    ['ink', ink, rail],
    ['muted', muted, rail],
    ['muted on hover', muted, hover],
    ['muted on the current item', muted, active],
    ['ink on the current item', ink, active],
  ] as const)('%s text meets 4.5:1', (_name, foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(TEXT)
  })
})
