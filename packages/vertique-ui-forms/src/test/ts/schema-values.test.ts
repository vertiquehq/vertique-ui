import { describe, expect, it } from 'vitest'
import {
  LIMITS,
  appendPointer,
  cloneJson,
  cloneModel,
  contentKey,
  deepEqual,
  escapeSegment,
  estimateSize,
  isSafeIntegerText,
  parsePointer,
  readPointer,
  resolveLocalPointer,
  setOwn,
  wildcardPointer
} from '../../main/ts/schema-values.js'

describe('JSON Pointer', () => {
  it('escapes tilde and slash and keeps dots literal', () => {
    expect(escapeSegment('a/b~c.d')).toBe('a~1b~0c.d')
    expect(appendPointer('/x', 'a/b')).toBe('/x/a~1b')
    expect(appendPointer('', 3)).toBe('/3')
    expect(parsePointer('/a~1b/c~0d')).toEqual(['a/b', 'c~d'])
    expect(parsePointer('')).toEqual([])
  })
  it('rejects malformed pointers', () => {
    for (const bad of ['a', '/a~', '/a~2', '/a~x']) expect(parsePointer(bad), bad).toBeUndefined()
  })
  it('reads only own properties and in-range indexes', () => {
    const data = { a: { 'b/c': [10, 20] } }
    expect(readPointer(data, '/a/b~1c/1')).toEqual({ found: true, value: 20 })
    expect(readPointer(data, '/a/b~1c/2').found).toBe(false)
    expect(readPointer(data, '/a/b~1c/01').found).toBe(false)
    expect(readPointer(data, '/__proto__').found).toBe(false)
    expect(readPointer(data, '/a/constructor').found).toBe(false)
    expect(readPointer(data, '/toString').found).toBe(false)
  })
  it('resolves local references, including percent encoding, and nothing else', () => {
    const doc = { $defs: { 'a b': { type: 'string' } } }
    expect(resolveLocalPointer(doc, '#/$defs/a%20b').found).toBe(true)
    expect(resolveLocalPointer(doc, '#').value).toBe(doc)
    expect(resolveLocalPointer(doc, 'http://x/y').found).toBe(false)
    expect(resolveLocalPointer(doc, '#/%E0%A4%A').found).toBe(false)
    expect(resolveLocalPointer(doc, '#/$defs/missing').found).toBe(false)
    expect(resolveLocalPointer(doc, '#/__proto__').found).toBe(false)
  })
  it('turns indexes into wildcards', () => {
    expect(wildcardPointer('/lines/3/qty')).toBe('/lines/*/qty')
    expect(wildcardPointer('/a~1b/0')).toBe('/a~1b/*')
  })
})

describe('estimateSize', () => {
  it('stops at the limit and treats cycles and exotic values as over', () => {
    expect(estimateSize({ a: 'x'.repeat(100) }, 1000)).toBeLessThan(1000)
    expect(estimateSize({ a: 'x'.repeat(5000) }, 1000)).toBeGreaterThan(1000)
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(estimateSize(cyclic, 1000)).toBeGreaterThan(1000)
    expect(estimateSize(() => 1, 1000)).toBeGreaterThan(1000)
    expect(estimateSize(new Date(), 1000)).toBeGreaterThan(1000)
    expect(estimateSize(Number.NaN, 1000)).toBeGreaterThan(1000)
    expect(estimateSize(10n, 1000)).toBeGreaterThan(1000)
  })
  it('handles very deep nesting without recursion', () => {
    let deep: unknown = 'x'
    for (let i = 0; i < 100000; i++) deep = [deep]
    expect(estimateSize(deep, 1_000_000)).toBeGreaterThan(0)
  })
})

describe('cloneJson', () => {
  it('copies plain JSON and drops undefined members', () => {
    const result = cloneJson({ a: 1, b: [1, { c: null }], d: undefined })
    expect(result).toEqual({ ok: true, value: { a: 1, b: [1, { c: null }] } })
  })
  it('breaks the link to the source', () => {
    const source = { a: { b: 1 } }
    const result = cloneJson(source)
    source.a.b = 2
    expect(result.ok && (result.value as typeof source).a.b).toBe(1)
  })
  it('refuses functions, symbols, bigint, class instances, cycles, NaN and excess depth', () => {
    class Box {}
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    for (const bad of [() => 1, Symbol('x'), 1n, new Box(), new Date(), cyclic, Number.NaN, { a: Number.POSITIVE_INFINITY }, [undefined]]) {
      expect(cloneJson(bad).ok, String(bad)).toBe(false)
    }
    let deep: unknown = 1
    for (let i = 0; i < LIMITS.depth + 3; i++) deep = { a: deep }
    expect(cloneJson(deep).ok).toBe(false)
  })
  it('refuses a value over the size limit and accepts one just under', () => {
    expect(cloneJson('x'.repeat(2000), 1000).ok).toBe(false)
    expect(cloneJson('x'.repeat(900), 1000).ok).toBe(true)
  })
  it('keeps a __proto__ key as data and never changes the prototype', () => {
    const source = JSON.parse('{"__proto__":{"polluted":true},"ok":1}')
    const result = cloneJson(source)
    expect(result.ok).toBe(true)
    const value = (result as { value: Record<string, unknown> }).value
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(value)).toEqual(['__proto__', 'ok'])
  })
})

describe('setOwn and deepEqual', () => {
  it('sets an own property named __proto__ without touching the prototype', () => {
    const target: Record<string, unknown> = {}
    setOwn(target, '__proto__', { x: 1 })
    expect(Object.getPrototypeOf(target)).toBe(Object.prototype)
    expect(Object.keys(target)).toEqual(['__proto__'])
  })
  it('compares structurally', () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true)
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(deepEqual([1, 2], [2, 1])).toBe(false)
    expect(deepEqual(0, -0)).toBe(true)
    expect(deepEqual(null, {})).toBe(false)
    expect(deepEqual([], {})).toBe(false)
  })
})

describe('isSafeIntegerText', () => {
  it('accepts canonical safe integers only', () => {
    for (const ok of ['0', '-1', '9007199254740991', '-9007199254740991']) expect(isSafeIntegerText(ok), ok).toBe(true)
    for (const bad of ['9007199254740992', '9223372036854775807', '01', '-0', '1.0', '', '1e3', ' 1']) {
      expect(isSafeIntegerText(bad), bad).toBe(false)
    }
  })
})

describe('cloneModel and contentKey', () => {
  it('allows the deep nesting an embedded schema needs but still refuses runaway depth', () => {
    const nest = (n: number): unknown => { let v: unknown = 'x'; for (let i = 0; i < n; i++) v = { a: v }; return v }
    expect(cloneModel(nest(40)).ok).toBe(true)
    expect(cloneJson(nest(40)).ok).toBe(false)
    expect(cloneModel(nest(80)).ok).toBe(false)
  })
  it('gives equal documents equal keys and different documents different keys', () => {
    expect(contentKey({ a: [1, 2] })).toBe(contentKey({ a: [1, 2] }))
    expect(contentKey({ a: [1, 2] })).not.toBe(contentKey({ a: [1, 3] }))
    expect(contentKey(undefined)).toBe('')
  })
  it('never lets an oversized or non-JSON document equal another', () => {
    const big = { t: 'x'.repeat(2000) }
    expect(contentKey(big, 1000)).not.toBe(contentKey({ t: 'x'.repeat(2000) }, 1000))
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    expect(contentKey(cyclic)).not.toBe(contentKey(cyclic.self === cyclic ? { ...cyclic } : {}))
  })
  it('keeps the key stable for the same object', () => {
    const doc = { a: 1 }
    const first = contentKey(doc)
    doc.a = 2
    expect(contentKey(doc)).toBe(first)
  })
})
