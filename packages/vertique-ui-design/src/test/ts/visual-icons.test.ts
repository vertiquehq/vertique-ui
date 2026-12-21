import { nothing } from 'lit';
import { describe, expect, it } from 'vitest';
import { icon, iconNames } from '../../main/ts/visual-icons.js';

interface Result {
  strings: readonly string[];
  values: unknown[];
  ['_$litType$']: number;
}

const markup = (result: unknown): string => (result as Result).strings.join('\u0000');

describe('icon', () => {
  it('resolves the names the packages rely on', () => {
    for (const name of [
      'arrow-left',
      'chevron-right',
      'refresh-cw',
      'check',
      'x',
      'clock',
      'search',
      'workflow',
      'inbox',
      'calendar',
      'send',
      'play',
      'pause',
      'rotate-ccw',
      'triangle-alert',
      'copy',
    ]) {
      expect(iconNames, name).toContain(name);
    }
  });

  it('returns an SVG template for every known name, each with at least one drawn shape', () => {
    for (const name of iconNames) {
      const result = icon(name) as unknown as Result;
      expect(result['_$litType$'], name).toBe(2);
      const shapes = result.values.find(Array.isArray) as unknown[] | undefined;
      expect(shapes?.length, name).toBeGreaterThan(0);
      expect(shapes?.every((shape) => shape !== undefined), name).toBe(true);
    }
  });

  it('is decorative and carries presentation attributes only', () => {
    const source = markup(icon('check'));
    expect(source).toContain('aria-hidden="true"');
    expect(source).toContain('focusable="false"');
    expect(source).toContain('viewBox="0 0 24 24"');
    expect(source).toContain('stroke="currentColor"');
    expect(source).not.toMatch(/\bstyle\s*=/i);
    expect(source).not.toMatch(/on[a-z]+\s*=/i);
    expect(source).not.toMatch(/<script|<foreignObject|href/i);
  });

  it('draws unknown and hostile names as the fallback without throwing', () => {
    const fallback = JSON.stringify((icon('circle') as unknown as Result).values);
    for (const name of ['no-such-icon', '', '__proto__', 'constructor', 'toString', '<svg onload=x>']) {
      expect(JSON.stringify((icon(name) as unknown as Result).values), name).toBe(fallback);
    }
  });

  it('marks only direction-dependent icons for mirroring', () => {
    const flip = (name: string): unknown => (icon(name) as unknown as Result).values[0];
    expect(flip('arrow-left')).toBe('');
    expect(flip('chevron-right')).toBe('');
    expect(flip('check')).toBe(nothing);
    expect(flip('refresh-cw')).toBe(nothing);
  });
});
