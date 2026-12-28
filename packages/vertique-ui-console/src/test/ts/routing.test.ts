import { describe, expect, it } from 'vitest'
import {
  intentTarget, normalizeBasePath, paramsEqual, paramsToSearch, parseLocation, safeHref, sanitizeParams, searchToParams,
  validateIntents, viewPath
} from '../../main/ts/routing.js'

describe('normalizeBasePath', () => {
  it('accepts clean prefixes and strips the trailing slash', () => {
    expect(normalizeBasePath('/ops')).toBe('/ops')
    expect(normalizeBasePath('/ops/')).toBe('/ops')
    expect(normalizeBasePath('/a/b-c/d_e')).toBe('/a/b-c/d_e')
    expect(normalizeBasePath('/')).toBe('')
  })

  it('rejects anything that could change origin or climb', () => {
    for (const bad of ['', 'ops', '//evil.example', '/a//b', '/a/../b', '/..', '/a/./b', '/a?x=1', '/a#x', '/a%2e%2e', '/a b', 'https://x', '/a\\b', 7, undefined, null]) {
      expect(normalizeBasePath(bad)).toBeUndefined()
    }
  })
})

describe('parseLocation', () => {
  it('reads the first segment under the prefix', () => {
    expect(parseLocation('/ops', '/ops/orders')).toEqual({ inside: true, view: 'orders', invalid: false })
    expect(parseLocation('/ops', '/ops/')).toEqual({ inside: true, view: undefined, invalid: false })
    expect(parseLocation('/ops', '/ops')).toEqual({ inside: true, view: undefined, invalid: false })
    expect(parseLocation('', '/orders')).toEqual({ inside: true, view: 'orders', invalid: false })
    expect(parseLocation('', '/')).toEqual({ inside: true, view: undefined, invalid: false })
  })

  it('ignores paths outside the prefix, including look-alike prefixes', () => {
    expect(parseLocation('/ops', '/other/x')).toEqual({ inside: false })
    expect(parseLocation('/ops', '/opsx/orders')).toEqual({ inside: false })
  })

  it('flags extra segments, bad encoding and unsafe ids', () => {
    expect(parseLocation('/ops', '/ops/a/b')).toEqual({ inside: true, view: undefined, invalid: true })
    expect(parseLocation('/ops', '/ops/%E0%A4%A')).toEqual({ inside: true, view: undefined, invalid: true })
    expect(parseLocation('/ops', '/ops/a%2Fb')).toEqual({ inside: true, view: undefined, invalid: true })
    expect(parseLocation('/ops', '/ops/%20')).toEqual({ inside: true, view: undefined, invalid: true })
  })

  it('round-trips viewPath', () => {
    expect(parseLocation('/ops', viewPath('/ops', 'shop.orders_1'))).toMatchObject({ view: 'shop.orders_1' })
  })
})

describe('sanitizeParams', () => {
  it('keeps small allowlisted string params', () => {
    expect(sanitizeParams({ filter: 'failed', order: '42' })).toEqual({ filter: 'failed', order: '42' })
  })

  it('drops sensitive names, bad keys and bad values', () => {
    expect(sanitizeParams({
      cursor: 'abc', pageToken: 'x', apiToken: 'x', password: 'x', secret: 'x', payload: '{}', draft: 'x', authorization: 'x', sessionId: 'x',
      'Bad Key': 'x', __proto__: 'x', '1abc': 'x',
      long: 'x'.repeat(257), ctrl: 'a\nb', empty: '', num: 5 as unknown as string, obj: {} as unknown as string, ok: 'yes'
    })).toEqual({ ok: 'yes' })
  })

  it('keeps sixteen params and drops the rest in key order', () => {
    const raw: Record<string, string> = {}
    for (let i = 0; i < 20; i += 1) raw[`k${String(i).padStart(2, '0')}`] = 'v'
    const result = sanitizeParams(raw)
    expect(Object.keys(result)).toEqual(Array.from({ length: 16 }, (_, i) => `k${String(i).padStart(2, '0')}`))
  })

  it('keeps a 256-character value and drops a 257-character one', () => {
    expect(sanitizeParams({ edge: 'x'.repeat(256), over: 'x'.repeat(257) })).toEqual({ edge: 'x'.repeat(256) })
  })

  it('rejects non-objects', () => {
    for (const raw of [undefined, null, 'a=b', ['a'], 3]) expect(sanitizeParams(raw)).toEqual({})
  })
})

describe('search strings', () => {
  it('serialises sorted and parses back', () => {
    expect(paramsToSearch({ b: '2', a: 'x y' })).toBe('?a=x+y&b=2')
    expect(paramsToSearch({})).toBe('')
    expect(searchToParams('?a=x+y&b=2')).toEqual({ a: 'x y', b: '2' })
  })

  it('keeps only the first duplicate and drops sensitive keys from a hostile URL', () => {
    expect(searchToParams('?filter=a&filter=b&cursor=zzz&token=t')).toEqual({ filter: 'a' })
  })

  it('compares params', () => {
    expect(paramsEqual({ a: '1' }, { a: '1' })).toBe(true)
    expect(paramsEqual({ a: '1' }, { a: '2' })).toBe(false)
    expect(paramsEqual({ a: '1' }, { a: '1', b: '2' })).toBe(false)
  })
})

describe('safeHref', () => {
  it('allows only same-origin paths and fragments', () => {
    expect(safeHref('/ops/orders')).toBe('/ops/orders')
    expect(safeHref('#orders')).toBe('#orders')
    for (const bad of ['//evil.example/x', 'https://evil.example', 'javascript:alert(1)', '/a b', '/\\evil', '', 'orders', undefined, 3]) {
      expect(safeHref(bad)).toBeUndefined()
    }
  })
})

describe('intents', () => {
  const intent = { event: 'vertique-order-selected', view: 'orders', param: 'order', detail: 'orderId' }
  const allowed = new Set(['overview', 'orders'])

  it('validates declarations', () => {
    expect(validateIntents([intent, { ...intent, event: 'Bad Event' }, { ...intent, view: 'a/b' }, { ...intent, param: 'cursor' }, { ...intent, detail: '' }, null])).toEqual([intent])
    expect(validateIntents('nope')).toEqual([])
  })

  it('maps event detail to a destination only when the view is permitted', () => {
    expect(intentTarget(intent, { orderId: '42' }, allowed)).toEqual({ view: 'orders', params: { order: '42' } })
    expect(intentTarget(intent, { orderId: '42' }, new Set(['overview']))).toBeUndefined()
  })

  it('ignores missing, empty, unsafe or oversized values', () => {
    for (const detail of [undefined, null, {}, { orderId: '' }, { orderId: 1.5 }, { orderId: {} }, { orderId: 'x'.repeat(257) }, { orderId: 'a\nb' }]) {
      expect(intentTarget(intent, detail, allowed)).toBeUndefined()
    }
    expect(intentTarget(intent, { orderId: 7 }, allowed)).toEqual({ view: 'orders', params: { order: '7' } })
  })

  it('defaults the detail key to the param name', () => {
    const plain = { event: 'x-picked', view: 'orders', param: 'order' }
    expect(intentTarget(plain, { order: 'abc' }, allowed)).toEqual({ view: 'orders', params: { order: 'abc' } })
  })
})

describe('per-console route limits', () => {
  it('counts valid entries in key order and applies the same limits on reload', () => {
    const limits = { maxParams: 2, maxValueLength: 3 }
    const params = { z: 'end', a: 'long', c: 'ok', b: '123', token: 'no' }
    expect(sanitizeParams(params, limits)).toEqual({ b: '123', c: 'ok' })
    expect(searchToParams(paramsToSearch(params), limits)).toEqual({ b: '123', c: 'ok' })
    expect(sanitizeParams(params)).toEqual({ a: 'long', b: '123', c: 'ok', z: 'end' })
  })

  it('never exceeds the defaults and can disable parameters', () => {
    const params = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['k' + i, 'v']))
    for (const value of [-1, 0.5, NaN, Infinity, 999]) {
      const limits = { maxParams: value, maxValueLength: value }
      expect(Object.keys(sanitizeParams({ ...params, a: 'x'.repeat(257) }, limits))).toHaveLength(16)
      expect(sanitizeParams({ a: 'x'.repeat(257) }, limits)).toEqual({})
    }
    expect(sanitizeParams(params, { maxParams: 0 })).toEqual({})
  })
})
