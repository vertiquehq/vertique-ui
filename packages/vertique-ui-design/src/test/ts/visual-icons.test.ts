import { describe, expect, it } from 'vitest';
import { icon, iconNames } from '../../main/ts/visual-icons.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** The slice of an SVG element the icon builder uses; the unit tests run without a DOM. */
class FakeElement {
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];

  constructor(
    readonly namespace: string,
    readonly tag: string,
  ) {}

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  append(...nodes: FakeElement[]): void {
    this.children.push(...nodes);
  }
}

const fakeDocument = { createElementNS: (namespace: string, tag: string) => new FakeElement(namespace, tag) };

const build = (name: string): FakeElement =>
  icon(name, fakeDocument as unknown as Document) as unknown as FakeElement;

const snapshot = (element: FakeElement): unknown => ({
  tag: element.tag,
  attributes: [...element.attributes],
  children: element.children.map(snapshot),
});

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

  it('builds an SVG element for every known name, each with at least one drawn shape', () => {
    for (const name of iconNames) {
      const svg = build(name);
      expect(svg.namespace, name).toBe(SVG_NS);
      expect(svg.tag, name).toBe('svg');
      expect(svg.children.length, name).toBeGreaterThan(0);
      for (const shape of svg.children) {
        expect(shape.namespace, name).toBe(SVG_NS);
        expect(['path', 'circle', 'ellipse', 'line', 'polyline', 'rect'], name).toContain(shape.tag);
        expect(shape.attributes.size, name).toBeGreaterThan(0);
      }
    }
  });

  it('is decorative and carries allowlisted presentation attributes only', () => {
    const svg = build('check');
    expect(Object.fromEntries(svg.attributes)).toEqual({
      class: 'icon',
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      focusable: 'false',
    });
    const allowed = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'fill']);
    for (const name of iconNames) {
      for (const shape of build(name).children) {
        for (const attribute of shape.attributes.keys()) expect(allowed, `${name} ${attribute}`).toContain(attribute);
        const fill = shape.attributes.get('fill');
        if (fill !== undefined) expect(['currentColor', 'none'], name).toContain(fill);
      }
    }
  });

  it('draws unknown and hostile names as the fallback without throwing', () => {
    const fallback = snapshot(build('circle'));
    for (const name of ['no-such-icon', '', '__proto__', 'constructor', 'toString', '<svg onload=x>']) {
      expect(snapshot(build(name)), name).toEqual(fallback);
    }
  });

  it('marks only direction-dependent icons for mirroring', () => {
    expect(build('arrow-left').attributes.get('data-flip')).toBe('');
    expect(build('chevron-right').attributes.get('data-flip')).toBe('');
    expect(build('check').attributes.has('data-flip')).toBe(false);
    expect(build('refresh-cw').attributes.has('data-flip')).toBe(false);
  });

  it('returns a new tree on every call and repeats the same drawing', () => {
    const first = build('workflow');
    const second = build('workflow');
    expect(second).not.toBe(first);
    expect(second.children[0]).not.toBe(first.children[0]);
    expect(snapshot(second)).toEqual(snapshot(first));
  });

  it('returns null without a document and never touches one at import', () => {
    expect(icon('check', undefined)).toBeNull();
    expect(typeof globalThis.document).toBe('undefined');
    expect(icon('check')).toBeNull();
  });

  it('uses the global document by default', () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { value: fakeDocument, configurable: true });
    try {
      expect((icon('check') as unknown as FakeElement).tag).toBe('svg');
    } finally {
      if (original) Object.defineProperty(globalThis, 'document', original);
      else Reflect.deleteProperty(globalThis, 'document');
    }
  });
});
