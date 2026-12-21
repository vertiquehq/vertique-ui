import { describe, expect, it } from 'vitest'
import type { ViewDescriptor } from '@vertique/ui-core'
import {
  OVERVIEW_ID, defaultViewId, groupViews, initials, isPermitted, isSafeViewId, normalizeViews, permittedViews, resolveSelection
} from '../../main/ts/views.js'

const view = (id: string, requires: string[] = [], extra: Partial<ViewDescriptor> = {}): ViewDescriptor => ({
  id, label: `Label ${id}`, requires, mount: () => () => undefined, ...extra
})

describe('normalizeViews', () => {
  it('keeps valid views in order', () => {
    const result = normalizeViews([view('b'), view('a')])
    expect(result.views.map((v) => v.id)).toEqual(['b', 'a'])
    expect(result.issues).toEqual([])
  })

  it('rejects the reserved overview id, duplicates, bad ids, bad labels and malformed descriptors', () => {
    const result = normalizeViews([
      view('overview'),
      view('ok'),
      view('ok'),
      view('has space'),
      view('../up'),
      { ...view('blank'), label: '  ' },
      { ...view('nomount'), mount: undefined },
      { ...view('badreq'), requires: ['a', 3] },
      { ...view('noreq'), requires: undefined },
      null,
      'text'
    ])
    expect(result.views.map((v) => v.id)).toEqual(['ok'])
    expect(result.issues.map((i) => i.code).sort()).toEqual([
      'duplicate-id', 'invalid-descriptor', 'invalid-descriptor', 'invalid-descriptor', 'invalid-descriptor', 'invalid-descriptor',
      'invalid-id', 'invalid-id', 'invalid-label', 'reserved-id'
    ].sort())
  })

  it('returns nothing for a non-array', () => {
    expect(normalizeViews(undefined).views).toEqual([])
    expect(normalizeViews({ length: 1 }).views).toEqual([])
  })
})

describe('permissions', () => {
  it('requires every action', () => {
    const can = (a: string): boolean => a === 'read'
    expect(isPermitted(view('x', ['read']), can)).toBe(true)
    expect(isPermitted(view('x', ['read', 'write']), can)).toBe(false)
  })

  it('treats an empty requirement as always permitted and a throwing check as denied', () => {
    expect(isPermitted(view('x', []), () => false)).toBe(true)
    expect(isPermitted(view('x', ['a']), () => { throw new Error('boom') })).toBe(false)
  })

  it('does not treat a truthy non-boolean as a grant', () => {
    expect(isPermitted(view('x', ['a']), (() => 'yes') as unknown as (a: string) => boolean)).toBe(false)
  })

  it('filters views', () => {
    const list = [view('a', ['x']), view('b', ['y'])]
    expect(permittedViews(list, (a) => a === 'y').map((v) => v.id)).toEqual(['b'])
  })
})

describe('resolveSelection', () => {
  const permitted = [view('tickets'), view('orders')]

  it('defaults to the first permitted view, or the overview when there is none', () => {
    expect(resolveSelection(undefined, permitted)).toMatchObject({ kind: 'view', view: { id: 'tickets' } })
    expect(resolveSelection('', permitted)).toMatchObject({ kind: 'view', view: { id: 'tickets' } })
    expect(resolveSelection(undefined, [])).toEqual({ kind: 'overview' })
    expect(defaultViewId([])).toBe(OVERVIEW_ID)
  })

  it('opens the overview only when asked explicitly', () => {
    expect(resolveSelection('overview', permitted)).toEqual({ kind: 'overview' })
  })

  it('gives the same unavailable result for unknown and forbidden ids', () => {
    expect(resolveSelection('secret', permitted)).toEqual({ kind: 'unavailable', id: 'secret' })
    expect(resolveSelection('missing', permitted)).toEqual({ kind: 'unavailable', id: 'missing' })
  })
})

describe('groupViews', () => {
  it('keeps first-appearance order and merges equal groups', () => {
    const groups = groupViews([view('a', [], { group: 'Work' }), view('b'), view('c', [], { group: 'Work' }), view('d', [], { group: ' ' })])
    expect(groups.map((g) => [g.group, g.views.map((v) => v.id)])).toEqual([['Work', ['a', 'c']], [undefined, ['b', 'd']]])
  })
})

describe('helpers', () => {
  it('validates ids', () => {
    expect(isSafeViewId('shop-orders_2.v1')).toBe(true)
    for (const bad of ['', '-x', 'a/b', 'a b', 'a%2f', 'x'.repeat(65), 7, undefined]) expect(isSafeViewId(bad)).toBe(false)
  })

  it('builds initials without surprises', () => {
    expect(initials('Ada Lovelace')).toBe('AL')
    expect(initials('  ada   king  lovelace ')).toBe('AL')
    expect(initials('Madonna')).toBe('M')
    expect(initials('')).toBe('')
    expect(initials(undefined)).toBe('')
    expect(initials('— —')).toBe('')
    expect(initials('édith piaf')).toBe('ÉP')
  })
})
