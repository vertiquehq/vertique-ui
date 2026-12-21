import { describe, expect, it } from 'vitest'
import {
  formatMessage, MessageSyntaxError, MissingArgumentError, validateMessage
} from '../../main/ts/locale-message.js'
import type { FormatEnvironment } from '../../main/ts/locale-message.js'

const env: FormatEnvironment = {
  language: 'en', number: (value) => new Intl.NumberFormat('en').format(value), lenient: false
}

describe('message syntax', () => {
  it.each([
    '{', '}', 'a {', 'a }', '{name', '{ }', '{1bad}', '{name,}', '{name, other}', '{name, number, integer}',
    '{n, plural}', '{n, plural, one {x}}', '{n, plural, other}', '{n, plural, other {x}',
    '{n, plural, zero {a} zero {b} other {c}}', '{n, plural, bogus {a} other {c}}', '{n, plural, =x {a} other {c}}',
    '{n, plural, offset:x other {c}}', '{n, select, =1 {a} other {c}}', '{n, select, a {a}}',
    "'{unterminated", '{a, select, x {{b, select, y {z}}} other {}}'
  ])('rejects %j', (message) => {
    expect(() => validateMessage(message)).toThrow(MessageSyntaxError)
  })

  it('rejects branch explosions and excessive nesting', () => {
    const many = `{n, select, ${Array.from({ length: 40 }, (_, i) => `k${i} {v}`).join(' ')} other {v}}`
    expect(() => validateMessage(many)).toThrow(MessageSyntaxError)
    const deep = '{a, select, x {'.repeat(8) + 'v' + '} other {}}'.repeat(8)
    expect(() => validateMessage(deep)).toThrow(MessageSyntaxError)
    expect(() => validateMessage('x'.repeat(4097))).toThrow(MessageSyntaxError)
  })

  it('caches parse failures consistently', () => {
    expect(() => validateMessage('{')).toThrow(MessageSyntaxError)
    expect(() => validateMessage('{')).toThrow(MessageSyntaxError)
  })
})

describe('formatting', () => {
  it('applies the plural offset and exact matches against the raw value', () => {
    const message = '{n, plural, offset:1 =0 {nobody} =1 {just you} one {you and # other} other {you and # others}}'
    expect(formatMessage(message, { n: 0 }, env)).toBe('nobody')
    expect(formatMessage(message, { n: 1 }, env)).toBe('just you')
    expect(formatMessage(message, { n: 2 }, env)).toBe('you and 1 other')
    expect(formatMessage(message, { n: 5 }, env)).toBe('you and 4 others')
  })

  it('accepts a numeric string for plural and number arguments, but not a decimal comma or junk', () => {
    expect(formatMessage('{n, plural, one {# item} other {# items}}', { n: '1' }, env)).toBe('1 item')
    expect(formatMessage('{n, number}', { n: '1234' }, env)).toBe('1,234')
    expect(() => formatMessage('{n, plural, other {x}}', { n: '1,5' }, env)).toThrow(MissingArgumentError)
    expect(() => formatMessage('{n, number}', { n: 'abc' }, env)).toThrow(MissingArgumentError)
  })

  it('throws for a missing argument unless lenient', () => {
    expect(() => formatMessage('{a}', {}, env)).toThrow(MissingArgumentError)
    expect(() => formatMessage('{a, select, x {1} other {2}}', {}, env)).toThrow(MissingArgumentError)
    expect(formatMessage('{a}|{n, number}|{c, plural, other {p}}|{s, select, x {1} other {2}}', {}, { ...env, lenient: true }))
      .toBe('||p|2')
  })

  it('does not read inherited properties as arguments', () => {
    expect(() => formatMessage('{toString}', {}, env)).toThrow(MissingArgumentError)
    expect(() => formatMessage('{constructor}', {}, env)).toThrow(MissingArgumentError)
  })

  it('keeps # literal outside plural and quoted inside', () => {
    expect(formatMessage('Item #1', {}, env)).toBe('Item #1')
    expect(formatMessage("{n, plural, other {'#' is # }}", { n: 3 }, env)).toBe('# is 3 ')
  })

  it('supports quoted sections with doubled apostrophes inside', () => {
    expect(formatMessage("'{a''b}'", {}, env)).toBe("{a'b}")
  })

  it('falls back to English plural rules for an unknown language tag', () => {
    expect(formatMessage('{n, plural, one {one} other {many}}', { n: 1 }, { ...env, language: 'not-a-language-tag' }))
      .toBe('one')
  })

  it('selects with number arguments by their text', () => {
    expect(formatMessage('{n, select, 1 {one} other {other}}', { n: 1 }, env)).toBe('one')
  })
})
