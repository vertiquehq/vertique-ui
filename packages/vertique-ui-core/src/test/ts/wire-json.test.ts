import { describe, expect, it } from 'vitest'
import { compareDecimal, decimal, parseJson, stringifyJson } from '../../main/ts/transport.js'

describe('parseJson', () => {
  it('keeps exact integer tokens outside the safe range as decimal strings', () => {
    expect(parseJson('9007199254740992')).toBe('9007199254740992')
    expect(parseJson('9007199254740993')).toBe('9007199254740993')
    expect(parseJson('9223372036854775807')).toBe('9223372036854775807')
    expect(parseJson('-9223372036854775808')).toBe('-9223372036854775808')
    expect(parseJson('{"v":9007199254740993,"w":[9007199254740993]}'))
      .toEqual({ v: '9007199254740993', w: ['9007199254740993'] })
  })

  it('keeps safe integers and fractions as numbers', () => {
    expect(parseJson('9007199254740991')).toBe(9007199254740991)
    expect(parseJson('-5')).toBe(-5)
    expect(parseJson('1.5')).toBe(1.5)
    expect(parseJson('1e3')).toBe(1000)
    expect(parseJson('[0,-0]')).toEqual([0, -0])
  })

  it('does not rewrite digits inside strings', () => {
    expect(parseJson('{"a":"9007199254740993","b":"x 9007199254740993 y"}'))
      .toEqual({ a: '9007199254740993', b: 'x 9007199254740993 y' })
  })

  it('parses escapes and unicode', () => {
    expect(parseJson('"a\\n\\u00e4\\ud83d\\ude00\\/"')).toBe('a\nä😀/')
  })

  it.each([
    '', ' ', '{', '[1,]', '{"a":1,}', '{"a" 1}', "{'a':1}", '01', '+1', '1.', '.5', '1e', '-', 'NaN', 'Infinity',
    'tru', 'nul', '"\u0001"', '"abc', '"\\x"', '"\\u12G4"', '[1] x', '\uFEFF{}', '1e999', '{"a":1 "b":2}', '[1 2]'
  ])('rejects malformed JSON %j', (text) => {
    expect(() => parseJson(text)).toThrow(SyntaxError)
  })

  it('rejects excessive nesting without overflowing the stack', () => {
    expect(() => parseJson('['.repeat(5000) + ']'.repeat(5000))).toThrow(SyntaxError)
  })

  it('does not let __proto__ replace a prototype', () => {
    const parsed = parseJson('{"__proto__":{"polluted":true},"a":1}') as Record<string, unknown>
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(parsed)).toEqual(['__proto__', 'a'])
  })

  it('takes the last duplicate like JSON.parse', () => {
    expect(parseJson('{"a":1,"a":2}')).toEqual({ a: 2 })
  })

  it('agrees with JSON.parse on ordinary documents', () => {
    const text = '{"a":[1,2.5,"x",null,true,false,{"b":{}}],"c":"\\"q\\""}'
    expect(parseJson(text)).toEqual(JSON.parse(text))
  })
})

describe('stringifyJson', () => {
  it('writes a bigint as an unquoted integer token', () => {
    expect(stringifyJson({ targetVersion: 9223372036854775807n })).toBe('{"targetVersion":9223372036854775807}')
    expect(stringifyJson([-9223372036854775808n, 0n])).toBe('[-9223372036854775808,0]')
  })

  it('rejects a bigint outside the signed 64-bit range', () => {
    expect(() => stringifyJson(9223372036854775808n)).toThrow(RangeError)
    expect(() => stringifyJson(-9223372036854775809n)).toThrow(RangeError)
  })

  it('rejects an ordinary unsafe integer instead of rounding it', () => {
    expect(() => stringifyJson(9007199254740993)).toThrow(RangeError)
    expect(() => stringifyJson({ v: 2 ** 60 })).toThrow(RangeError)
    expect(stringifyJson(9007199254740991)).toBe('9007199254740991')
  })

  it('rejects non-finite numbers, functions, symbols and cycles', () => {
    expect(() => stringifyJson(NaN)).toThrow(RangeError)
    expect(() => stringifyJson(Infinity)).toThrow(RangeError)
    expect(() => stringifyJson({ f: () => 1 })).toThrow(TypeError)
    expect(() => stringifyJson(Symbol('x'))).toThrow(TypeError)
    const cycle: Record<string, unknown> = {}
    cycle.self = cycle
    expect(() => stringifyJson(cycle)).toThrow(TypeError)
    expect(() => stringifyJson(undefined)).toThrow(TypeError)
  })

  it('escapes strings, drops undefined members and nulls array holes', () => {
    expect(stringifyJson({ a: 'q"\n\u0001', b: undefined, c: [undefined, null] }))
      .toBe('{"a":"q\\"\\n\\u0001","c":[null,null]}')
    expect(stringifyJson('\ud800')).toBe('"\\ud800"')
    expect(stringifyJson(-0)).toBe('0')
  })

  it('quotes a decimal string and keeps the bigint unquoted when mixed', () => {
    expect(stringifyJson({ expectedRevision: decimal('9223372036854775807'), n: 5n }))
      .toBe('{"expectedRevision":"9223372036854775807","n":5}')
  })

  it('round-trips exact tokens through parse and stringify', () => {
    const parsed = parseJson('{"v":9007199254740993}') as { v: string }
    expect(stringifyJson({ v: BigInt(parsed.v) })).toBe('{"v":9007199254740993}')
  })

  it('serializes dates through toJSON and unwraps boxed primitives', () => {
    expect(stringifyJson({ d: new Date(0) })).toBe('{"d":"1970-01-01T00:00:00.000Z"}')
    expect(stringifyJson(Object(3))).toBe('3')
  })

  it('refuses excessive depth', () => {
    let nested: unknown = 1
    for (let i = 0; i < 400; i++) {
      nested = [nested]
    }
    expect(() => stringifyJson(nested)).toThrow(RangeError)
  })
})

describe('decimal', () => {
  it('accepts canonical non-negative values up to the signed 64-bit maximum', () => {
    expect(decimal('0')).toBe('0')
    expect(decimal('9223372036854775807')).toBe('9223372036854775807')
    expect(decimal(42)).toBe('42')
    expect(decimal(9007199254740991)).toBe('9007199254740991')
    expect(decimal(12n)).toBe('12')
  })

  it.each([
    '', '-1', '+1', '01', '1.0', '1e3', ' 1', '1 ', '0x10', '9223372036854775808', '99999999999999999999', 'abc', '１２'
  ])('rejects string %j', (value) => {
    expect(() => decimal(value)).toThrow()
  })

  it.each([-1, -0, 1.5, NaN, Infinity, 9007199254740992, 2 ** 63])('rejects number %s', (value) => {
    expect(() => decimal(value)).toThrow()
  })

  it('rejects other types and out-of-range bigint', () => {
    expect(() => decimal(undefined)).toThrow(TypeError)
    expect(() => decimal(null)).toThrow(TypeError)
    expect(() => decimal({})).toThrow(TypeError)
    expect(() => decimal(-1n)).toThrow()
    expect(() => decimal(9223372036854775808n)).toThrow()
  })
})

describe('compareDecimal', () => {
  it('compares by integer value, not lexically', () => {
    expect(compareDecimal('9', '10')).toBeLessThan(0)
    expect(compareDecimal('10', '9')).toBeGreaterThan(0)
    expect(compareDecimal('9007199254740993', '9007199254740992')).toBeGreaterThan(0)
    expect(compareDecimal('9223372036854775807', '9223372036854775807')).toBe(0)
  })
})
