import { describe, expect, it } from 'vitest';
import { COLOR_TOKENS, CONTRAST_PAIRS, resolveToken } from '@vertique/ui-testing/palette';

describe('catalogue tokens', () => {
  it('selects the requested scheme from light-dark()', () => {
    const pair = 'light-dark(#f8f8f5, #121a1c)';
    expect(resolveToken(pair, false)).toBe('#f8f8f5');
    expect(resolveToken(pair, true)).toBe('#121a1c');
  });

  it('normalizes supported hex colours and leaves unsupported values unresolved', () => {
    expect(resolveToken('#2Af', true)).toBe('#22aaff');
    expect(resolveToken('#5B2A86', false)).toBe('#5b2a86');
    expect(resolveToken('rebeccapurple', false)).toBeUndefined();
  });

  it('lists swatches for both colours in every contrast row', () => {
    expect(CONTRAST_PAIRS.length).toBeGreaterThan(0);
    for (const { fg, bg, need } of CONTRAST_PAIRS) {
      expect(COLOR_TOKENS).toContain(fg);
      expect(COLOR_TOKENS).toContain(bg);
      expect([3, 4.5]).toContain(need);
    }
  });
});
