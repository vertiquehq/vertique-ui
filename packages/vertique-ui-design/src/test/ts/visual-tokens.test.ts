import { describe, expect, it } from 'vitest';
import { colorTokens, fontTokens, radiusToken, tokenDeclarations, type ColorToken } from '../../main/ts/visual-tokens.js';
import { failures, hue, indicatorPairs, textPairs, withOverrides } from '@vertique/ui-testing/palette';

const BLUE = [195, 250] as const;
const NEUTRALS: readonly ColorToken[] = ['bg', 'panel', 'soft', 'ink', 'muted', 'line', 'line-strong'];
const BLUES: readonly ColorToken[] = ['accent', 'accent-soft', 'primary', 'focus'];
const SCHEMES = [0, 1] as const;

describe('default palette', () => {
  it('meets the contrast contract in light and dark', () => {
    expect(failures(withOverrides({}))).toEqual([]);
  });

  it('audits both the text and the indicator pairs', () => {
    expect(textPairs.length).toBeGreaterThan(20);
    expect(indicatorPairs.length).toBeGreaterThanOrEqual(8);
  });

  it('reports a pair that falls short', () => {
    const weak = withOverrides({ muted: ['#c8ccd0', '#3a3f44'] });
    expect(failures(weak)).toEqual(expect.arrayContaining([expect.stringContaining('light: muted on panel')]));
  });

  it.each(NEUTRALS.flatMap((name) => SCHEMES.map((scheme) => [name, scheme] as const)))(
    'keeps neutral %s cool in scheme %i: blue channel at least the red channel',
    (name, scheme) => {
      const hex = colorTokens[name][scheme];
      const [r, , b] = [1, 3, 5].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16)) as [number, number, number];
      expect(b).toBeGreaterThanOrEqual(r);
    },
  );

  it.each(BLUES.flatMap((name) => SCHEMES.map((scheme) => [name, scheme] as const)))(
    'keeps %s blue in scheme %i',
    (name, scheme) => {
      const value = hue(colorTokens[name][scheme]);
      expect(value).toBeDefined();
      expect(value).toBeGreaterThanOrEqual(BLUE[0]);
      expect(value).toBeLessThanOrEqual(BLUE[1]);
    },
  );

  it('uses no teal or green outside the success status', () => {
    for (const [name, pair] of Object.entries(colorTokens)) {
      if (name.startsWith('success')) {
        continue;
      }
      for (const hex of pair) {
        const value = hue(hex);
        if (value !== undefined) {
          expect(value < 150 || value > 195, `${name} ${hex}`).toBe(true);
        }
      }
    }
  });
});

describe('font tokens', () => {
  it('name the Vertique web fonts first and end in a system fallback', () => {
    expect(fontTokens.font).toMatch(/^"Inter Variable", Inter, /);
    expect(fontTokens.display).toMatch(/^"Schibsted Grotesk Variable", "Schibsted Grotesk", /);
    expect(fontTokens.mono).toMatch(/^"JetBrains Mono Variable", "JetBrains Mono", /);
    expect(fontTokens.font).toMatch(/sans-serif$/);
    expect(fontTokens.display).toMatch(/sans-serif$/);
    expect(fontTokens.mono).toMatch(/monospace$/);
  });

  it('carry no serif family, no URL and no network reference', () => {
    expect(Object.keys(fontTokens).sort()).toEqual(['display', 'font', 'mono']);
    for (const stack of Object.values(fontTokens)) {
      expect(stack).not.toMatch(/(?<!sans-)serif|Georgia|Iowan|Palatino|Times/);
      expect(stack).not.toMatch(/url\(|https?:|@font-face/);
    }
  });
});

describe('token declarations', () => {
  it('declare every token once, with the host override name', () => {
    const lines = tokenDeclarations().split('\n').map((line) => line.trim());
    const names = lines.map((line) => /^--vq-([a-z-]+):/.exec(line)?.[1]);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...Object.keys(colorTokens), ...Object.keys(fontTokens), 'radius']);
    expect(lines.at(-1)).toBe(`--vq-radius: var(--vq-theme-radius, ${radiusToken});`);
  });

  it('write each color as a light-dark pair so a theme can supply a pair of its own', () => {
    for (const line of tokenDeclarations().split('\n').filter((entry) => /light-dark/.test(entry))) {
      expect(line.trim()).toMatch(/^--vq-([a-z-]+): var\(--vq-theme-\1, light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)\);$/);
    }
  });
});
