// Design tokens: one source for the stylesheet and for the contrast tests.
//
// The default palette is the Vertique site palette: cool grays with a blue accent. Components read
// the --vq-* custom properties. Each is declared on :host as
//   --vq-x: var(--vq-theme-x, light-dark(<light>, <dark>))
// so a host overrides a token by setting --vq-theme-x on any ancestor (the value inherits through
// every nested shadow root, and through the confirmation dialog) or directly on the element. An
// override may itself be a light-dark() pair: the pair resolves where the token is used, so the
// override follows the same mode as the default. Dark values apply when the inherited color-scheme
// resolves to dark: the page sets `color-scheme: dark` (or `light dark` to follow the operating
// system), or an element carries data-theme="dark". Nothing is declared as --vq-x without the theme
// indirection, because a plain :host declaration would discard an inherited override.

/** A color token as a [light, dark] pair. */
export type ColorPair = readonly [light: string, dark: string];

export const colorTokens = {
  bg: ['#f7f9fb', '#0a0d10'],
  panel: ['#ffffff', '#13171b'],
  soft: ['#f2f5f8', '#1c2025'],
  ink: ['#14181d', '#e9ebed'],
  muted: ['#4f555b', '#bcc1c6'],
  /** Decorative hairlines only. Control boundaries use line-strong. */
  line: ['#dde1e5', '#272c31'],
  /** Boundaries of controls and other required non-text indicators (3:1). */
  'line-strong': ['#6c737a', '#7b828a'],
  /** Accent text and markers: the readable blue, 4.5:1 on every surface above. */
  accent: ['#1f68a8', '#6fb4e6'],
  'accent-soft': ['#e3f0fb', '#0d2b47'],
  /** Filled controls, links and the brand mark. */
  primary: ['#2470b4', '#46a4ec'],
  'on-primary': ['#ffffff', '#0a0d10'],
  danger: ['#b3261e', '#ff8f84'],
  'danger-soft': ['#fdeceb', '#3a1c1f'],
  'on-danger': ['#ffffff', '#2a0b08'],
  success: ['#17694f', '#5dcaa5'],
  'success-soft': ['#e2f3ec', '#12261f'],
  warning: ['#7a5200', '#e5b567'],
  'warning-soft': ['#f8efd9', '#2a2110'],
  focus: ['#1f68a8', '#6fb4e6'],
} as const satisfies Record<string, ColorPair>;

export type ColorToken = keyof typeof colorTokens;

/**
 * Font stacks. Each names the Vertique web font first, then a system stack, so a host that serves the
 * fonts gets them and a host that does not still renders legibly. The fonts are never loaded from
 * here: @font-face rules must live in the page, not in a shadow root.
 */
export const fontTokens = {
  font: '"Inter Variable", Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  display: '"Schibsted Grotesk Variable", "Schibsted Grotesk", "Inter Variable", Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  mono: '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, "Liberation Mono", monospace',
} as const satisfies Record<string, string>;

export const radiusToken = '0.375rem';

/** The custom-property declarations for :host, with the host override path on every token. */
export function tokenDeclarations(): string {
  const lines: string[] = [];
  for (const [name, [light, dark]] of Object.entries(colorTokens)) {
    lines.push(`--vq-${name}: var(--vq-theme-${name}, light-dark(${light}, ${dark}));`);
  }
  for (const [name, stack] of Object.entries(fontTokens)) {
    lines.push(`--vq-${name}: var(--vq-theme-${name}, ${stack});`);
  }
  lines.push(`--vq-radius: var(--vq-theme-radius, ${radiusToken});`);
  return lines.join('\n  ');
}

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex: string): number {
  const channel = (offset: number): number => {
    const value = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** WCAG contrast ratio between two #rrggbb colors. */
export function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
}
