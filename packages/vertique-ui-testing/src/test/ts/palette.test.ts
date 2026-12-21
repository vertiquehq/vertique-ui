import { describe, expect, it } from 'vitest';
import { BOUNDARY, TEXT, failures, hue, indicatorPairs, textPairs, withOverrides } from '@vertique/ui-testing/palette';

describe('palette contrast', () => {
  it('distinguishes text from indicators in each mode', () => {
    expect(textPairs).toContainEqual(['muted', 'panel']);
    expect(indicatorPairs).toContainEqual(['focus', 'panel']);
    expect(TEXT).toBe(4.5);
    expect(BOUNDARY).toBe(3);

    const palette = withOverrides({
      panel: ['#ffffff', '#ffffff'],
      muted: ['#777777', '#000000'],
      focus: ['#777777', '#999999'],
    });
    const issues = failures(palette).filter((line) => /: (muted|focus) on panel /.test(line));
    expect(issues).toEqual([
      'light: muted on panel is 4.48:1, needs 4.5:1',
      'dark: focus on panel is 2.85:1, needs 3:1',
    ]);
  });

  it('wraps hue into positive degrees and leaves gray without a hue', () => {
    expect(hue('#ff00ff')).toBe(300);
    expect(hue('#808080')).toBeUndefined();
  });
});
