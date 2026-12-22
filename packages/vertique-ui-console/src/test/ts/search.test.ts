import { describe, expect, it } from 'vitest'
import { buildEntries, moveIndex, normalizeText, permittedCommands, rankEntries } from '../../main/ts/search.js'
import { createLocaleContext } from '@vertique/ui-core'

const { formatMessage } = createLocaleContext({ languages: ['en'] })
const open = new Set(['overview', 'tickets', 'orders'])
const can = (action: string): boolean => action === 'ok'

describe('permittedCommands', () => {
  const run = (): void => undefined

  it('keeps commands the caller may use', () => {
    const result = permittedCommands([
      { id: 'a', label: 'Open orders', view: 'orders' },
      { id: 'b', label: 'Do thing', run, requires: ['ok'] }
    ], open, can)
    expect(result.map((c) => c.id)).toEqual(['a', 'b'])
  })

  it('hides forbidden, orphaned, duplicate and malformed commands', () => {
    const result = permittedCommands([
      { id: 'forbidden', label: 'Secret', run, requires: ['nope'] },
      { id: 'orphan', label: 'To nowhere', view: 'admin' },
      { id: 'dup', label: 'One', run },
      { id: 'dup', label: 'Two', run },
      { id: 'noaction', label: 'Nothing' },
      { id: 'both', label: 'Both', view: 'orders', run },
      { id: 'blank', label: ' ', run },
      { id: 'bad id', label: 'x', run },
      { id: 'badreq', label: 'x', run, requires: 'ok' },
      { id: 'throws', label: 'x', run, requires: ['ok'] },
      null
    ], open, (a) => { if (a === 'ok') return true; throw new Error('x') })
    expect(result.map((c) => c.id)).toEqual(['dup', 'throws'])
  })

  it('returns nothing for a non-array', () => {
    expect(permittedCommands(undefined, open, can)).toEqual([])
  })
})

describe('buildEntries', () => {
  const entries = buildEntries({
    formatMessage,
    destinations: [{ id: 'tickets', label: 'Tickets', group: 'Support' }, { id: 'orders', label: 'Orders' }],
    saved: [{ id: 's1', label: 'Failed runs', view: 'orders', params: { filter: 'failed', cursor: 'x' } }],
    commands: [{ id: 'c1', label: 'Reload cache', run: () => undefined }, { id: 'c2', label: 'Open tickets filtered', view: 'tickets', params: { filter: 'mine', token: 'x' } }],
    canSaveCurrent: true
  })

  it('lists overview, destinations, saved views, commands and the save action in order', () => {
    expect(entries.map((e) => e.id)).toEqual(['go:overview', 'go:tickets', 'go:orders', 'saved:s1', 'cmd:c1', 'cmd:c2', 'action:save-view'])
    expect(entries[1]?.label).toBe('Go to Tickets')
  })

  it('sanitises params on navigation actions', () => {
    expect(entries.find((e) => e.id === 'saved:s1')?.action).toEqual({ type: 'navigate', view: 'orders', params: { filter: 'failed' } })
    expect(entries.find((e) => e.id === 'cmd:c2')?.action).toEqual({ type: 'navigate', view: 'tickets', params: { filter: 'mine' } })
  })

  it('omits the save action when there is nothing to save', () => {
    const none = buildEntries({ formatMessage, destinations: [], saved: [], commands: [], canSaveCurrent: false })
    expect(none.map((e) => e.id)).toEqual(['go:overview'])
  })
})

describe('rankEntries', () => {
  const entries = buildEntries({
    formatMessage,
    destinations: [{ id: 'tickets', label: 'Support tickets', group: 'Support' }, { id: 'orders', label: 'Order history' }, { id: 'out', label: 'Reports' }],
    saved: [], commands: [], canSaveCurrent: false
  })

  it('returns everything for an empty query, capped', () => {
    expect(rankEntries(entries, '   ')).toHaveLength(entries.length)
    expect(rankEntries(entries, '', 2)).toHaveLength(2)
  })

  it('requires every token to match', () => {
    expect(rankEntries(entries, 'order hist').map((e) => e.id)).toEqual(['go:orders'])
    expect(rankEntries(entries, 'order zzz')).toEqual([])
  })

  it('prefers label prefixes over word prefixes and keeps ties in order', () => {
    const ids = rankEntries(entries, 'o').map((e) => e.id)
    expect(ids[0]).toBe('go:overview')
    expect(rankEntries(entries, 'go to').map((e) => e.id)).toEqual(entries.map((e) => e.id))
  })

  it('matches group names and ignores case and diacritics', () => {
    expect(rankEntries(entries, 'SUPPORT').map((e) => e.id)).toEqual(['go:tickets'])
    expect(normalizeText('Éclair ÅNGSTRÖM')).toBe('eclair angstrom')
  })

  it('never offers a destination that was not supplied', () => {
    expect(rankEntries(entries, 'admin')).toEqual([])
  })
})

describe('moveIndex', () => {
  it('wraps and handles empty lists', () => {
    expect(moveIndex(0, -1, 3)).toBe(2)
    expect(moveIndex(2, 1, 3)).toBe(0)
    expect(moveIndex(-1, 1, 3)).toBe(0)
    expect(moveIndex(-1, -1, 3)).toBe(2)
    expect(moveIndex(0, 1, 0)).toBe(-1)
  })
})
