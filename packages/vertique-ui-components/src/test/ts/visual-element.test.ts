import { describe, expect, it } from 'vitest';
import * as components from '../../main/ts/index.js';

describe('components entry', () => {
  it('exports the foundation names and nothing else at runtime', () => {
    expect(Object.keys(components).sort()).toEqual(['confirmAction', 'icon', 'sharedStyles', 'withUiContext']);
  });

  it('loads without a DOM and registers no element', () => {
    expect(typeof components.withUiContext).toBe('function');
    expect(typeof components.confirmAction).toBe('function');
  });
});
