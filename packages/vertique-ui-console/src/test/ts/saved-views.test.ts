import { describe, expect, it } from 'vitest'
import {
  MAX_LABEL, MAX_SAVED, checkLabel, createSavedView, createSessionSavedViewStore, sanitizeSavedViews, visibleSavedViews
} from '../../main/ts/saved-views.js'

const saved = (id: string, label: string, view = 'orders') => ({ id, label, view, params: {} })

describe('checkLabel', () => {
  it('trims and collapses whitespace', () => {
    expect(checkLabel('  Failed   last\tweek ', [])).toEqual({ ok: true, label: 'Failed last week' })
  })

  it('rejects empty, overlong and duplicate names', () => {
    expect(checkLabel('   ', [])).toEqual({ ok: false, reason: 'empty' })
    expect(checkLabel(undefined, [])).toEqual({ ok: false, reason: 'empty' })
    expect(checkLabel('x'.repeat(MAX_LABEL + 1), [])).toEqual({ ok: false, reason: 'tooLong' })
    expect(checkLabel('x'.repeat(MAX_LABEL), [])).toMatchObject({ ok: true })
    expect(checkLabel('FAILED', [saved('1', 'failed')])).toEqual({ ok: false, reason: 'duplicate' })
  })

  it('counts characters, not UTF-16 units', () => {
    expect(checkLabel('😀'.repeat(MAX_LABEL), [])).toMatchObject({ ok: true })
  })

  it('refuses a new view when the list is full', () => {
    const many = Array.from({ length: MAX_SAVED }, (_, i) => saved(`id${i}`, `n${i}`))
    expect(checkLabel('another', many)).toEqual({ ok: false, reason: 'full' })
  })
})

describe('sanitizeSavedViews', () => {
  it('drops malformed, duplicate and unsafe entries and cleans params', () => {
    const result = sanitizeSavedViews([
      saved('a', 'One'),
      saved('a', 'Duplicate id'),
      { id: 'b', label: 'Two', view: 'orders', params: { cursor: 'secret', filter: 'failed' } },
      { id: 'c', label: '', view: 'orders' },
      { id: 'd', label: 'Bad view', view: '../x' },
      { id: 'bad id', label: 'Bad id', view: 'orders' },
      { label: 'No id', view: 'orders' },
      null, 'x', 7
    ])
    expect(result.map((v) => v.id)).toEqual(['a', 'b'])
    expect(result[1]?.params).toEqual({ filter: 'failed' })
  })

  it('caps the list and tolerates a non-array', () => {
    const many = Array.from({ length: MAX_SAVED + 10 }, (_, i) => saved(`id${i}`, `n${i}`))
    expect(sanitizeSavedViews(many)).toHaveLength(MAX_SAVED)
    expect(sanitizeSavedViews({})).toEqual([])
  })
})

describe('visibleSavedViews', () => {
  it('hides views whose destination is no longer permitted', () => {
    const list = [saved('1', 'A', 'orders'), saved('2', 'B', 'gone'), saved('3', 'C', 'overview')]
    expect(visibleSavedViews(list, new Set(['overview', 'orders'])).map((v) => v.id)).toEqual(['1', '3'])
  })
})

describe('createSavedView', () => {
  it('stores the destination and sanitised params only', () => {
    const result = createSavedView('  Mine ', 'orders', { filter: 'failed', token: 'x' }, [], () => 'id-1')
    expect(result).toEqual({ ok: true, view: { id: 'id-1', label: 'Mine', view: 'orders', params: { filter: 'failed' } } })
  })

  it('reports why it cannot save', () => {
    expect(createSavedView('', 'orders', {}, [])).toEqual({ ok: false, reason: 'empty' })
    expect(createSavedView('x', '../up', {}, [])).toEqual({ ok: false, reason: 'invalidView' })
    expect(createSavedView('A', 'orders', {}, [saved('1', 'a')])).toEqual({ ok: false, reason: 'duplicate' })
  })
})

describe('session store', () => {
  it('saves, upserts, removes and returns copies', async () => {
    const store = createSessionSavedViewStore()
    const signal = new AbortController().signal
    await store.save(saved('1', 'A'), signal)
    await store.save({ ...saved('1', 'A2') }, signal)
    await store.save(saved('2', 'B'), signal)
    const loaded = await store.load(signal)
    expect(loaded.map((v) => v.label)).toEqual(['A2', 'B'])
    ;(loaded[0] as { label: string }).label = 'mutated'
    expect((await store.load(signal))[0]?.label).toBe('A2')
    await store.remove('1', signal)
    expect((await store.load(signal)).map((v) => v.id)).toEqual(['2'])
  })

  it('does not share state between stores', async () => {
    const a = createSessionSavedViewStore()
    const b = createSessionSavedViewStore()
    await a.save(saved('1', 'A'), new AbortController().signal)
    expect(await b.load(new AbortController().signal)).toEqual([])
  })
})
