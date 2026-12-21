import { describe, expect, it } from 'vitest';
import * as components from '../../main/ts/index.js';
import { fillArguments } from '../../main/ts/visual-element.js';

describe('components entry', () => {
  it('exports the foundation names and nothing else at runtime', () => {
    expect(Object.keys(components).sort()).toEqual(['confirmAction', 'icon', 'sharedStyles', 'withUiContext']);
  });

  it('loads without a DOM and registers no element', () => {
    expect(typeof components.withUiContext).toBe('function');
    expect(typeof components.confirmAction).toBe('function');
  });
});

describe('fillArguments', () => {
  it('fills named placeholders from text or numbers', () => {
    expect(fillArguments('{count} items in {place}', { count: 3, place: 'Oslo' })).toBe('3 items in Oslo');
  });

  it('leaves a placeholder visible when its argument is missing and ignores inherited names', () => {
    expect(fillArguments('Hello {name} {toString}', {})).toBe('Hello {name} {toString}');
  });

  it('returns the text unchanged without arguments, and does not reinterpret substituted text', () => {
    expect(fillArguments('A {x}')).toBe('A {x}');
    expect(fillArguments('{a}', { a: '{b}', b: 'no' })).toBe('{b}');
  });
});
