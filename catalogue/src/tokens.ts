// Read the live design tokens from a mounted element and judge their contrast. The token names are the
// documented host-facing ones: an element declares `--vq-<name>`, a host overrides it with `--vq-theme-<name>`.

import { colorTokens, contrast } from '@vertique/ui-design'
import type { ColorToken } from '@vertique/ui-design'

export const COLOR_TOKENS = Object.keys(colorTokens) as ColorToken[]

/** Foreground, background and the ratio the pair must reach: 4.5 for text, 3 for focus and control boundaries. */
export const CONTRAST_PAIRS: readonly { fg: ColorToken; bg: ColorToken; need: number; use: string }[] = [
  { fg: 'ink', bg: 'bg', need: 4.5, use: 'Body text' },
  { fg: 'muted', bg: 'bg', need: 4.5, use: 'Secondary text' },
  { fg: 'on-primary', bg: 'primary', need: 4.5, use: 'Primary button label' },
  { fg: 'on-danger', bg: 'danger', need: 4.5, use: 'Destructive button label' },
  { fg: 'danger', bg: 'bg', need: 4.5, use: 'Error text' },
  { fg: 'accent', bg: 'bg', need: 4.5, use: 'Accent text' },
  { fg: 'focus', bg: 'bg', need: 3, use: 'Focus indicator' },
  { fg: 'line-strong', bg: 'bg', need: 3, use: 'Control boundary' }
]

/** Picks the side of `light-dark(a, b)` that applies, or returns a plain `#rrggbb` unchanged. */
export function resolveToken(value: string, dark: boolean): string | undefined {
  const text = value.trim()
  const pair = /^light-dark\(\s*([^,]+?)\s*,\s*([^)]+?)\s*\)$/.exec(text)
  const picked = pair ? (dark ? pair[2] : pair[1]) : text
  return picked !== undefined && /^#[0-9a-f]{6}$/i.test(picked) ? picked.toLowerCase() : undefined
}

export interface TokenReading { readonly name: ColorToken; readonly declared: string; readonly resolved: string | undefined }

export function readTokens(probe: Element, dark: boolean): TokenReading[] {
  const style = getComputedStyle(probe)
  return COLOR_TOKENS.map(name => {
    const declared = style.getPropertyValue(`--vq-${name}`).trim()
    return { name, declared, resolved: resolveToken(declared, dark) }
  })
}

export const ratio = (a: string, b: string): number => contrast(a, b)
