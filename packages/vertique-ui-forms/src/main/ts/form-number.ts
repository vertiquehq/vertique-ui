// Locale-aware numeric entry that never guesses. A typed value is accepted only when it uses the entry
// locale's decimal separator and no grouping; anything that could be read two ways is refused with a
// specific reason. The canonical value is built from digits, never through floating point first.

import { isSafeIntegerText } from './schema-values.js'

export interface NumberInfo {
  /** The decimal separator of the entry locale. */
  readonly decimal: string
  /** Maps the locale's own digits to ASCII digits. */
  readonly digits: ReadonlyMap<string, string>
}

export const ASCII_INFO: NumberInfo = Object.freeze({ decimal: '.', digits: new Map<string, string>() })

/** Derives separator and digits from a locale's number formatter (for example `LocaleContext.number`). */
export function numberInfo(format: (value: number) => string): NumberInfo {
  const digits = new Map<string, string>()
  try {
    for (let n = 0; n <= 9; n++) {
      const glyph = format(n)
      if (glyph.length > 0 && glyph !== String(n)) digits.set(glyph, String(n))
    }
    const one = format(1)
    const five = format(5)
    const sample = format(1.5)
    let decimal = '.'
    if (sample.startsWith(one) && sample.endsWith(five) && sample.length > one.length + five.length) {
      const middle = sample.slice(one.length, sample.length - five.length)
      if (middle.length >= 1 && middle.length <= 2) decimal = middle
    }
    return { decimal, digits }
  } catch {
    return ASCII_INFO
  }
}

export type EntryFailure = 'empty' | 'invalid' | 'ambiguous'

export type NumberEntry =
  | { ok: true; negative: boolean; integer: string; fraction: string; canonical: string }
  | { ok: false; reason: EntryFailure }

const GROUPING = new Set(['.', ',', ' ', '\u00a0', '\u202f', '\u2009', "'", '\u2019', '_'])
const IGNORED = /[\u200e\u200f\u061c]/g

export function parseEntry(text: string, info: NumberInfo): NumberEntry {
  let source = text.replace(IGNORED, '').trim()
  if (source === '') return { ok: false, reason: 'empty' }
  if (info.digits.size > 0) {
    let mapped = ''
    for (const glyph of source) mapped += info.digits.get(glyph) ?? glyph
    source = mapped
  }
  let negative = false
  if (source[0] === '-' || source[0] === '\u2212') {
    negative = true
    source = source.slice(1)
  }
  let integer = ''
  let fraction = ''
  let seenDecimal = false
  let ambiguous = false
  for (const glyph of source) {
    if (glyph >= '0' && glyph <= '9') {
      if (seenDecimal) fraction += glyph
      else integer += glyph
    } else if (glyph === info.decimal && !seenDecimal) {
      seenDecimal = true
    } else if (GROUPING.has(glyph) || glyph === info.decimal) {
      ambiguous = true
    } else {
      return { ok: false, reason: 'invalid' }
    }
  }
  if (ambiguous) return { ok: false, reason: 'ambiguous' }
  if (integer === '' && fraction === '') return { ok: false, reason: 'invalid' }
  integer = integer.replace(/^0+(?=\d)/, '')
  if (integer === '') integer = '0'
  const zero = /^0*$/.test(integer) && /^0*$/.test(fraction)
  if (zero) negative = false
  const canonical = `${negative ? '-' : ''}${integer}${fraction === '' ? '' : `.${fraction}`}`
  return { ok: true, negative, integer, fraction, canonical }
}

export type NumberConversion = { ok: true; value: number } | { ok: false; reason: 'notInteger' | 'unsafe' }

/** Converts a parsed entry to a JSON number only when the result is exact. */
export function toNumber(entry: Extract<NumberEntry, { ok: true }>, integerOnly: boolean): NumberConversion {
  const fractionDigits = entry.fraction.replace(/0+$/, '')
  if (integerOnly) {
    if (fractionDigits !== '') return { ok: false, reason: 'notInteger' }
    const text = `${entry.negative ? '-' : ''}${entry.integer}`
    if (!isSafeIntegerText(text)) return { ok: false, reason: 'unsafe' }
    return { ok: true, value: Number(text) }
  }
  const text = `${entry.negative ? '-' : ''}${entry.integer}${fractionDigits === '' ? '' : `.${fractionDigits}`}`
  const value = Number(text)
  // Exact means the number prints back to the same digits, so JSON carries precisely what was typed.
  if (!Number.isFinite(value) || plainDecimal(value) !== text) return { ok: false, reason: 'unsafe' }
  return { ok: true, value }
}

/** Plain decimal text of a number without exponent or grouping, in ASCII digits with a '.' separator. */
export function plainDecimal(value: number): string {
  const text = String(value)
  if (!/e/i.test(text)) return text
  return value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
}

/** Text for an input that shows a canonical ASCII decimal using the entry locale's decimal separator. */
export function canonicalToText(canonical: string, info: NumberInfo): string {
  return info.decimal === '.' ? canonical : canonical.replace('.', info.decimal)
}
