import { describe, expect, it } from 'vitest'
import { query, segment } from '../../main/ts/transport.js'
import { unsafePath } from '../../main/ts/wire-path.js'

describe('segment', () => {
  it('encodes delimiters and reserved characters', () => {
    expect(segment('a/b')).toBe('a%2Fb')
    expect(segment('a?b#c')).toBe('a%3Fb%23c')
    expect(segment('a\\b')).toBe('a%5Cb')
    expect(segment("it's (x)*!")).toBe('it%27s%20%28x%29%2A%21')
    expect(segment('100%')).toBe('100%25')
    expect(segment('ä')).toBe('%C3%A4')
    expect(segment('..a')).toBe('..a')
  })

  it('refuses traversal and empty segments', () => {
    expect(() => segment('..')).toThrow(RangeError)
    expect(() => segment('.')).toThrow(RangeError)
    expect(() => segment('')).toThrow(RangeError)
    expect(() => segment('../x')).toThrow(RangeError)
    expect(() => segment('a/./b')).toThrow(RangeError)
    expect(() => segment('..\\x')).toThrow(RangeError)
    expect(() => segment(undefined as unknown as string)).toThrow(TypeError)
  })

  it('refuses a lone surrogate', () => {
    expect(() => segment('\ud800')).toThrow()
  })

  it('produces output that passes the path safety check', () => {
    for (const value of ['a/b', '%2e%2e', 'x y', '\\', 'ä€', '...']) {
      expect(unsafePath(`/orders/${segment(value)}`)).toBeUndefined()
    }
  })
})

describe('query', () => {
  it('builds in insertion order and skips absent values', () => {
    expect(query({ a: '1', b: undefined, c: null, d: false, e: 0 })).toBe('?a=1&d=false&e=0')
    expect(query({})).toBe('')
    expect(query({ a: undefined })).toBe('')
  })

  it('encodes keys and values', () => {
    expect(query({ 'a&b': 'c=d&e f#' })).toBe('?a%26b=c%3Dd%26e%20f%23')
  })

  it('refuses unsafe numbers and empty names', () => {
    expect(() => query({ a: 9007199254740993 })).toThrow(RangeError)
    expect(() => query({ a: NaN })).toThrow(RangeError)
    expect(() => query({ '': 'x' })).toThrow(RangeError)
    expect(query({ a: 1.5 })).toBe('?a=1.5')
  })
})

describe('unsafePath', () => {
  it.each([
    '/orders/open?limit=10&cursor=abc%3D',
    '/a',
    '/a/b%2Fc',
    '/x?y=a/b?c'
  ])('accepts %s', (path) => {
    expect(unsafePath(path)).toBeUndefined()
  })

  it.each([
    '', 'a/b', 'https://evil.example/x', '//evil.example/x', '/\\evil', '/a\\b', '/a/../b', '/a/./b', '/a/%2e%2e/b',
    '/a/%2E/b', '/a/..%2Fb', '/a/%2e%2e%5cb', '/a#frag', '/a b', '/a\n', '/a\r\nHost: x', '/a?x=1#y', '/ä', '/a%zz',
    '/a%', '/a//b', '/a/%ff', '/a"b', '/a<b', '/a|b', '/a[0]'
  ])('rejects %j', (path) => {
    expect(unsafePath(path)).toBeTypeOf('string')
  })

  it('rejects non-strings and overlong paths', () => {
    expect(unsafePath(undefined)).toBeTypeOf('string')
    expect(unsafePath(`/${'a'.repeat(9000)}`)).toBeTypeOf('string')
  })
})
