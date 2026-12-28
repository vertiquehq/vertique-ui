import { describe, expect, it } from 'vitest'
import { ASCII_INFO, canonicalToText, numberInfo, parseEntry, plainDecimal, toNumber, type NumberInfo } from '../../main/ts/form-number.js'

const FI: NumberInfo = numberInfo(v => new Intl.NumberFormat('fi-FI', { useGrouping: false, maximumFractionDigits: 3 }).format(v))
const EN: NumberInfo = numberInfo(v => new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 3 }).format(v))
const AR: NumberInfo = numberInfo(v => new Intl.NumberFormat('ar-EG', { useGrouping: false, maximumFractionDigits: 3 }).format(v))

function ok(text: string, info: NumberInfo) {
  const entry = parseEntry(text, info)
  if (!entry.ok) throw new Error(`expected ok for ${text}: ${entry.reason}`)
  return entry
}

describe('numberInfo', () => {
  it('reads the separator from the formatter', () => {
    expect(EN.decimal).toBe('.')
    expect(FI.decimal).toBe(',')
    expect(AR.decimal).toBe('٫')
    expect(AR.digits.get('٣')).toBe('3')
  })
  it('falls back to ASCII when the formatter throws', () => {
    expect(numberInfo(() => { throw new Error('x') })).toBe(ASCII_INFO)
  })
})

describe('parseEntry', () => {
  it('accepts the locale decimal separator only', () => {
    expect(ok('12.50', EN).canonical).toBe('12.50')
    expect(ok('12,50', FI).canonical).toBe('12.50')
    expect(ok('-0,5', FI).canonical).toBe('-0.5')
    expect(ok(',5', FI).canonical).toBe('0.5')
    expect(ok('007', EN).canonical).toBe('7')
    expect(ok('5.', EN).canonical).toBe('5')
  })
  it('refuses a value that could be read two ways', () => {
    for (const text of ['1,234', '1.234,5', '1 234', '1\u00a0234', "1'234", '1_000', '1.2.3']) {
      expect(parseEntry(text, EN).ok, text).toBe(false)
    }
    expect(parseEntry('1.234', FI)).toEqual({ ok: false, reason: 'ambiguous' })
    expect(parseEntry('1,234', EN)).toEqual({ ok: false, reason: 'ambiguous' })
    expect(parseEntry('1,2,3', FI)).toEqual({ ok: false, reason: 'ambiguous' })
  })
  it('refuses empty, signs without digits and non-numeric text', () => {
    expect(parseEntry('', EN)).toEqual({ ok: false, reason: 'empty' })
    expect(parseEntry('   ', EN)).toEqual({ ok: false, reason: 'empty' })
    for (const text of ['-', '.', 'abc', '1e5', '+5', '5-', '--5', '0x10', 'NaN', 'Infinity', '1/2', '٣']) {
      const result = parseEntry(text, EN)
      expect(result.ok, text).toBe(false)
    }
  })
  it('does not turn negative zero into a negative number', () => {
    expect(ok('-0', EN).canonical).toBe('0')
    expect(ok('-0.00', EN).canonical).toBe('0.00')
  })
  it('reads the digits of the entry locale', () => {
    expect(ok('١٢٫٥', AR).canonical).toBe('12.5')
  })
  it('accepts the typographic minus and ignores bidi marks', () => {
    expect(ok('\u22125', EN).canonical).toBe('-5')
    expect(ok('\u200e5\u200e', EN).canonical).toBe('5')
  })
})

describe('toNumber', () => {
  const num = (text: string, integer: boolean, info: NumberInfo = EN) => toNumber(ok(text, info), integer)
  it('converts exact values', () => {
    expect(num('42', true)).toEqual({ ok: true, value: 42 })
    expect(num('42.0', true)).toEqual({ ok: true, value: 42 })
    expect(num('12.5', false)).toEqual({ ok: true, value: 12.5 })
    expect(num('-9007199254740991', true)).toEqual({ ok: true, value: -9007199254740991 })
  })
  it('refuses fractions for integers and unsafe magnitudes', () => {
    expect(num('1.5', true)).toEqual({ ok: false, reason: 'notInteger' })
    expect(num('9007199254740992', true)).toEqual({ ok: false, reason: 'unsafe' })
    expect(num('9007199254740993', true)).toEqual({ ok: false, reason: 'unsafe' })
    expect(num('9223372036854775807', true)).toEqual({ ok: false, reason: 'unsafe' })
    expect(num('-9223372036854775808', true)).toEqual({ ok: false, reason: 'unsafe' })
  })
  it('accepts a decimal only when it prints back to the same digits', () => {
    expect(num('123456789012345', false)).toEqual({ ok: true, value: 123456789012345 })
    expect(num('0.123456789012345', false)).toEqual({ ok: true, value: 0.123456789012345 })
    expect(num('0.30000000000000004', false)).toEqual({ ok: true, value: 0.1 + 0.2 })
    expect(num('0.12345678901234567890', false)).toEqual({ ok: false, reason: 'unsafe' })
    expect(num('9007199254740993.5', false)).toEqual({ ok: false, reason: 'unsafe' })
    expect(num('1e5'.replace('e5', '00000'), false)).toEqual({ ok: true, value: 100000 })
  })
  it('keeps trailing zeros from changing the result', () => {
    expect(num('12.50', false)).toEqual({ ok: true, value: 12.5 })
    expect(num('0.0', false)).toEqual({ ok: true, value: 0 })
    expect(num('-0.0', false)).toEqual({ ok: true, value: 0 })
  })
  it('keeps zero distinct from empty', () => {
    expect(num('0', true)).toEqual({ ok: true, value: 0 })
    expect(parseEntry('', EN).ok).toBe(false)
  })
})

describe('text conversion', () => {
  it('shows a canonical decimal with the locale separator', () => {
    expect(canonicalToText('12.5', FI)).toBe('12,5')
    expect(canonicalToText('12.5', EN)).toBe('12.5')
  })
  it('never uses an exponent', () => {
    expect(plainDecimal(1e21)).not.toMatch(/e/i)
    expect(plainDecimal(0.0000001)).not.toMatch(/e/i)
    expect(plainDecimal(12.5)).toBe('12.5')
  })
})
