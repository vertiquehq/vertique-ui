// The contrast contract a palette must meet in each mode. Shared by the default palette's test and by
// any test that audits an alternate theme, so both are held to the same pairs.

import { colorTokens, contrast, type ColorPair, type ColorToken } from '@vertique/ui-design'

export type Palette = Readonly<Record<ColorToken, ColorPair>>

/** Normal text: 4.5:1 (WCAG 2.2 AA). */
export const TEXT = 4.5
/** Required non-text indicators: 3:1. */
export const BOUNDARY = 3

/** Pairs where the first colour is drawn as text or an icon on the second. */
export const textPairs: readonly (readonly [ColorToken, ColorToken])[] = [
  ['ink', 'bg'],
  ['ink', 'panel'],
  ['ink', 'soft'],
  ['ink', 'accent-soft'],
  ['ink', 'danger-soft'],
  ['ink', 'success-soft'],
  ['ink', 'warning-soft'],
  ['muted', 'bg'],
  ['muted', 'panel'],
  ['muted', 'soft'],
  ['muted', 'accent-soft'],
  ['accent', 'bg'],
  ['accent', 'panel'],
  ['accent', 'soft'],
  ['accent', 'accent-soft'],
  ['primary', 'bg'],
  ['primary', 'panel'],
  ['primary', 'soft'],
  ['on-primary', 'primary'],
  ['on-danger', 'danger'],
  ['danger', 'bg'],
  ['danger', 'panel'],
  ['danger', 'soft'],
  ['danger', 'danger-soft'],
  ['success', 'panel'],
  ['success', 'success-soft'],
  ['warning', 'panel'],
  ['warning', 'warning-soft'],
]

/** Pairs where the first colour is a boundary or indicator drawn against the second. */
export const indicatorPairs: readonly (readonly [ColorToken, ColorToken])[] = [
  ['line-strong', 'bg'],
  ['line-strong', 'panel'],
  ['line-strong', 'soft'],
  ['line-strong', 'accent-soft'],
  ['focus', 'bg'],
  ['focus', 'panel'],
  ['focus', 'soft'],
  ['focus', 'accent-soft'],
]

/** The default palette with `overrides` applied, as a host theme would. */
export function withOverrides(overrides: Partial<Record<ColorToken, ColorPair>>): Palette {
  return { ...colorTokens, ...overrides } as Palette
}

/** Every pair that falls short, as readable lines; empty when the palette meets the contract. */
export function failures(palette: Palette): string[] {
  const found: string[] = []
  for (const [mode, scheme] of [['light', 0], ['dark', 1]] as const) {
    for (const [pairs, need] of [[textPairs, TEXT], [indicatorPairs, BOUNDARY]] as const) {
      for (const [foreground, background] of pairs) {
        const ratio = contrast(palette[foreground][scheme], palette[background][scheme])
        if (ratio < need) {
          found.push(`${mode}: ${foreground} on ${background} is ${ratio.toFixed(2)}:1, needs ${need}:1`)
        }
      }
    }
  }
  return found
}

/** Hue in degrees (0-360) of a #rrggbb color; undefined for a gray. */
export function hue(hex: string): number | undefined {
  const [r, g, b] = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  if (delta < 0.02) {
    return undefined
  }
  const raw = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return (raw * 60 + 360) % 360
}

export const COLOR_TOKENS = Object.keys(colorTokens) as readonly ColorToken[]

/** Foreground, background and the ratio the pair must reach: 4.5 for text, 3 for focus and control boundaries. */
export const CONTRAST_PAIRS: readonly { fg: ColorToken; bg: ColorToken; need: number; use: string }[] = [
  { fg: 'ink', bg: 'bg', need: TEXT, use: 'Body text' },
  { fg: 'muted', bg: 'bg', need: TEXT, use: 'Secondary text' },
  { fg: 'on-primary', bg: 'primary', need: TEXT, use: 'Primary button label' },
  { fg: 'on-danger', bg: 'danger', need: TEXT, use: 'Destructive button label' },
  { fg: 'danger', bg: 'bg', need: TEXT, use: 'Error text' },
  { fg: 'accent', bg: 'bg', need: TEXT, use: 'Accent text' },
  { fg: 'focus', bg: 'bg', need: BOUNDARY, use: 'Focus indicator' },
  { fg: 'line-strong', bg: 'bg', need: BOUNDARY, use: 'Control boundary' }
]

/** Picks the side of `light-dark(a, b)` that applies, or returns a plain colour unchanged. */
export function resolveToken(value: string, dark: boolean): string | undefined {
  const text = value.trim()
  const pair = /^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(text)
  const picked = pair ? (dark ? pair[2] : pair[1]) : text
  if (picked && /^#[0-9a-f]{3}$/i.test(picked)) return `#${[...picked.slice(1)].map(digit => digit + digit).join('')}`.toLowerCase()
  return picked && /^#[0-9a-f]{6}$/i.test(picked) ? picked.toLowerCase() : undefined
}

export interface TokenReading { readonly name: ColorToken; readonly declared: string; readonly resolved: string | undefined }

export function readTokens(probe: Element, dark: boolean): TokenReading[] {
  const style = getComputedStyle(probe)
  return COLOR_TOKENS.map(name => {
    const declared = style.getPropertyValue(`--vq-${name}`).trim()
    return { name, declared, resolved: resolveToken(declared, dark) }
  })
}
