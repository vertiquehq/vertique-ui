// ICU MessageFormat behaviour through the locale context. These cases carried over from the former
// hand-written formatter; the expectations are those of FormatJS, which is the standard now.

import { describe, expect, it } from 'vitest'
import { createLocaleContext } from '../../main/ts/index.js'
import type { LocaleDiagnostic } from '../../main/ts/index.js'

const english = createLocaleContext({ languages: ['en'] })
const fmt = (message: string, values?: Record<string, string | number>): string =>
  english.formatMessage({ id: 'icu.m', defaultMessage: message }, values)

/** Formats a translation through a pack: a message that cannot be used shows the English source instead. */
function viaPack(message: string, values?: Record<string, string | number>): { text: string; diagnostics: LocaleDiagnostic[] } {
  const diagnostics: LocaleDiagnostic[] = []
  const locale = createLocaleContext({
    languages: ['fi', 'en'], overrides: { fi: { 'icu.m': message } }, onDiagnostic: (d) => diagnostics.push(d)
  })
  return { text: locale.formatMessage({ id: 'icu.m', defaultMessage: 'ENGLISH' }, values), diagnostics }
}

describe('message syntax', () => {
  it.each([
    '{', 'a {', '{name', '{ }', '{name,}', '{name, other}',
    '{n, plural}', '{n, plural, one {x}}', '{n, plural, other}', '{n, plural, other {x}',
    '{n, select, a {a}}'
  ])('reports %j as malformed and falls back to the next source', (message) => {
    const { text, diagnostics } = viaPack(message, { n: 1, name: 'x' })
    expect(text, message).toBe('ENGLISH')
    expect(diagnostics.map((d) => d.reason), message).toContain('malformed')
  })

  it('accepts what the standard accepts and the former formatter refused', () => {
    expect(viaPack('a }').text).toBe('a }') // a lone closing brace is text
    expect(viaPack('{n, plural, bogus {a} other {c}}', { n: 1 }).text).toBe('c') // an unknown selector never matches
    expect(viaPack("'{unterminated").text).toBe('{unterminated') // an open quote runs to the end
  })
})

describe('formatting', () => {
  it('applies the plural offset and exact matches against the raw value', () => {
    const message = '{n, plural, offset:1 =0 {nobody} =1 {just you} one {you and # other} other {you and # others}}'
    expect(fmt(message, { n: 0 })).toBe('nobody')
    expect(fmt(message, { n: 1 })).toBe('just you')
    expect(fmt(message, { n: 2 })).toBe('you and 1 other')
    expect(fmt(message, { n: 5 })).toBe('you and 4 others')
  })

  it('accepts numeric text for plural and number arguments', () => {
    expect(fmt('{n, plural, one {# item} other {# items}}', { n: '1' })).toBe('1 item')
    expect(fmt('{n, number}', { n: '1234' })).toBe('1,234')
  })

  it('renders a missing value as empty text in the English source and reports a translation that needs one', () => {
    expect(fmt('{a}|{c, plural, other {p}}|{s, select, x {1} other {2}}', {})).toBe('|p|2')
    const { text, diagnostics } = viaPack('{a}', {})
    expect(text).toBe('ENGLISH')
    expect(diagnostics.map((d) => d.reason)).toContain('malformed')
  })

  it('does not read inherited properties as values', () => {
    expect(fmt('[{toString}][{constructor}]')).toBe('[][]')
    expect(viaPack('{toString}').text).toBe('ENGLISH')
  })

  it('keeps # literal outside a plural and quoted inside', () => {
    expect(fmt('Item #1')).toBe('Item #1')
    expect(fmt("{n, plural, other {'#' is # }}", { n: 3 })).toBe('# is 3 ')
  })

  it('supports quoted sections with doubled apostrophes inside', () => {
    expect(fmt("'{a''b}'")).toBe("{a'b}")
  })

  it('selects with number values by their text', () => {
    expect(fmt('{n, select, 1 {one} other {other}}', { n: 1 })).toBe('one')
  })

  it('formats a bare number placeholder without digit grouping, and a number placeholder with it', () => {
    expect(fmt('{n}', { n: 1234.5 })).toBe('1234.5')
    expect(fmt('{n, number}', { n: 1234.5 })).toBe('1,234.5')
  })

  it('accepts a number style that the former formatter refused', () => {
    expect(fmt('{n, number, integer}', { n: 1234.5 })).toBe('1,235')
  })
})
