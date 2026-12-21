import { describe, expect, it } from 'vitest'
import { describeFigure, figureText, freshness, visibleCards } from '../../main/ts/overview.js'
import type { Translate } from '../../main/ts/search.js'

const t: Translate = (_key, english, args) => english.replace(/\{(\w+)\}/g, (_m, name: string) => String(args?.[name] ?? `{${name}}`))
const text = (card: Parameters<typeof describeFigure>[0]): string => {
  const { value, basis } = figureText(describeFigure(card), t, (n) => String(n))
  return `${value} ${basis}`
}

describe('figures', () => {
  it('says a first page is loaded, not total', () => {
    expect(text({ id: 'a', label: 'A', count: 25, more: true })).toBe('25 loaded, more available')
    expect(text({ id: 'a', label: 'A', count: 25 })).toBe('25 loaded')
    expect(text({ id: 'a', label: 'A', count: 25, basis: 'loaded', more: true })).not.toMatch(/\bof\b|total/)
  })

  it('claims a total only when the server gave one and no further page exists', () => {
    expect(text({ id: 'a', label: 'A', count: 25, basis: 'total' })).toBe('25 total')
    expect(text({ id: 'a', label: 'A', count: 25, basis: 'total', more: true })).toBe('25 loaded, more available')
  })

  it('shows zero honestly', () => {
    expect(text({ id: 'a', label: 'A', count: 0 })).toBe('0 loaded')
  })

  it('never invents a number from bad input', () => {
    for (const count of [undefined, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60, '7' as unknown as number]) {
      expect(describeFigure({ id: 'a', label: 'A', count })).toEqual({ kind: 'unavailable' })
    }
  })

  it('respects explicit loading and unavailable states even when a count is present', () => {
    expect(describeFigure({ id: 'a', label: 'A', count: 3, status: 'loading' })).toEqual({ kind: 'loading' })
    expect(describeFigure({ id: 'a', label: 'A', count: 3, status: 'unavailable' })).toEqual({ kind: 'unavailable' })
  })
})

describe('visibleCards', () => {
  const open = new Set(['overview', 'tickets'])
  const can = (action: string): boolean => action === 'ok'

  it('hides cards the caller cannot use and cards pointing at forbidden views', () => {
    const result = visibleCards([
      { id: 'a', label: 'A', view: 'tickets', requires: ['ok'] },
      { id: 'b', label: 'B', requires: ['nope'] },
      { id: 'c', label: 'C', view: 'admin' },
      { id: 'd', label: 'D' }
    ], open, can)
    expect(result.map((c) => c.id)).toEqual(['a', 'd'])
  })

  it('drops malformed and duplicate cards and survives a throwing check', () => {
    const result = visibleCards([
      { id: 'a', label: 'A' }, { id: 'a', label: 'again' }, { id: '', label: 'x' }, { id: 'b', label: ' ' }, { id: 'c', label: 'C', requires: 'ok' }, { id: 'e', label: 'E', requires: ['ok'] }, null, 4
    ], open, (a) => { if (a === 'ok') throw new Error('x'); return true })
    expect(result.map((c) => c.id)).toEqual(['a'])
    expect(visibleCards('nope', open, can)).toEqual([])
  })
})

describe('freshness', () => {
  it('normalises dates, numbers and ISO strings', () => {
    const now = Date.UTC(2026, 11, 19, 10, 0, 0)
    expect(freshness(new Date(now))).toBe(now)
    expect(freshness(now)).toBe(now)
    expect(freshness('2026-12-19T10:00:00Z')).toBe(now)
  })

  it('returns undefined for unusable values', () => {
    for (const bad of [undefined, null, '', 'soon', Number.NaN, new Date('x'), {}]) expect(freshness(bad)).toBeUndefined()
  })
})
