import { describe, expect, it } from 'vitest';
import { pseudo } from '@vertique/ui-testing';

describe('pseudo', () => {
  it('accents labels and rounds forty percent expansion up', () => {
    expect(pseudo('Save')).toBe('[Sávé ··]');
    expect(pseudo('ys ys ys')).toBe('[ýš ýš ýš ···]');
  });

  it('counts Unicode letters once each and ignores digits and punctuation', () => {
    expect(pseudo('𐐀語 123!')).toBe('[𐐀語 123! ·]');
  });

  it('preserves nested placeholders and expands only the surrounding text', () => {
    const plural = '{count, plural, one {Save} other {# saves}}';
    expect(pseudo(`y ${plural} s`)).toBe(`[ý ${plural} š ·]`);
  });

  it('keeps tag markers intact and accents only the text between them', () => {
    expect(pseudo('Read <b>the guide</b> now<br/>')).toBe('[Réád <b>thé güídé</b> ñöw<br/> ······]');
    expect(pseudo('<link>Save</link>')).toBe('[<link>Sávé</link> ··]');
  });

  it('treats a less-than sign that starts no tag as text', () => {
    expect(pseudo('a < b')).toBe('[á < b ·]');
  });

  it.each(['', '123…', '{name} / {date}'])('leaves "%s" unchanged without literal letters', (value) => {
    expect(pseudo(value)).toBe(value);
  });

  it('does not append a suffix inside an unfinished placeholder', () => {
    expect(pseudo('Save {name')).toMatch(/\{name$/);
  });
});
