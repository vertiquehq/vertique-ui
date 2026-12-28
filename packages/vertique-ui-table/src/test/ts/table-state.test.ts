import { describe, expect, it } from 'vitest'
import {
  ariaSortOf,
  cellText,
  columnsKey,
  distinctColumns,
  distinctFilters,
  draftFrom,
  filterKind,
  filtersKey,
  initiallyShown,
  keyRows,
  nextSort
} from '../../main/ts/table-state.js'
import { reportedFilterValues } from '../../main/ts/table-state.js'
import type { TableColumn, TableFilter } from '../../main/ts/table-state.js'

const column = (id: string, extra: Partial<TableColumn> = {}): TableColumn => ({ id, label: id, ...extra })

describe('cell text', () => {
  it('shows strings, finite numbers, booleans and bigints from the column field', () => {
    const row = { a: 'text', b: 4, c: true, d: 12n, e: Number.NaN, f: { nested: 1 }, g: null, h: undefined, i: [1] }
    expect(['a', 'b', 'c', 'd'].map((id) => cellText(row, column(id)))).toEqual(['text', '4', 'true', '12'])
    expect(['e', 'f', 'g', 'h', 'i', 'missing'].map((id) => cellText(row, column(id)))).toEqual(['', '', '', '', '', ''])
  })

  it('does not read inherited fields as data of the row', () => {
    expect(cellText({}, column('toString'))).toBe('')
  })

  it('uses the cell function as text and never trusts a throw or a non-string result', () => {
    const row = { a: 1 }
    expect(cellText(row, column('x', { cell: () => '<b>bold</b>' }))).toBe('<b>bold</b>')
    expect(cellText(row, column('x', { cell: () => { throw new Error('no') } }))).toBe('')
    expect(cellText(row, column('x', { cell: (() => 5) as unknown as TableColumn['cell'] }))).toBe('')
  })
})

describe('row keys', () => {
  it('keys rows by the field and keeps their order', () => {
    expect(keyRows([{ id: 'b' }, { id: 'a' }, { id: 3 }], 'id').map((row) => row.id)).toEqual(['b', 'a', '3'])
  })

  it('gives a row without a usable key a position key and never merges or drops rows', () => {
    const keyed = keyRows([{ id: 'a' }, { id: '' }, {}, { id: 'a' }, { id: Number.NaN }, { id: {} }], 'id')
    expect(keyed).toHaveLength(6)
    expect(new Set(keyed.map((row) => row.id)).size).toBe(6)
    expect(keyed.map((row) => row.id)).toEqual(['a', '#1', '#2', 'a#3', '#4', '#5'])
  })

  it('keeps the very row object', () => {
    const row = { id: 'a' }
    expect(keyRows([row], 'id')[0]!.row).toBe(row)
  })
})

describe('filters', () => {
  const filters: TableFilter[] = [
    { id: 'name', label: 'Name' },
    { id: 'state', label: 'State', options: [{ value: 'open', label: 'Open' }, { value: 'done', label: 'Done' }] },
    { id: 'kind', label: 'Kind', kind: 'select', options: [{ value: 'a', label: 'A' }] }
  ]

  it('derives the kind from the options unless it is stated', () => {
    expect(filters.map(filterKind)).toEqual(['text', 'select', 'select'])
    expect(filterKind({ id: 'x', label: 'X', kind: 'text', options: [{ value: 'a', label: 'A' }] })).toBe('text')
  })

  it('reports trimmed, non-empty values of known filters only', () => {
    expect(reportedFilterValues(filters, { name: '  report ', state: '', kind: 'a', unknown: 'x' })).toEqual({ name: 'report', kind: 'a' })
  })

  it('drops a select value that is not one of its options', () => {
    expect(reportedFilterValues(filters, { state: 'archived' })).toEqual({})
    expect(reportedFilterValues(filters, { state: 'done' })).toEqual({ state: 'done' })
  })

  it('ignores inherited keys and non-string values in a draft', () => {
    expect(reportedFilterValues(filters, { name: 5 } as unknown as Record<string, string>)).toEqual({})
    expect(reportedFilterValues([{ id: 'toString', label: 'x' }], {})).toEqual({})
  })

  it('starts the draft from the host values for known filters and empty otherwise', () => {
    expect(draftFrom(filters, { name: 'x', other: 'y' })).toEqual({ name: 'x', state: '', kind: '' })
    expect(draftFrom(filters, undefined)).toEqual({ name: '', state: '', kind: '' })
  })

  it('keeps the first of repeated filter ids', () => {
    expect(distinctFilters([{ id: 'a', label: 'one' }, { id: 'a', label: 'two' }]).map((filter) => filter.label)).toEqual(['one'])
  })
})

describe('sort', () => {
  it('goes ascending, descending, then none on the same column', () => {
    expect(nextSort(undefined, 'a')).toEqual({ columnId: 'a', direction: 'ascending' })
    expect(nextSort({ columnId: 'a', direction: 'ascending' }, 'a')).toEqual({ columnId: 'a', direction: 'descending' })
    expect(nextSort({ columnId: 'a', direction: 'descending' }, 'a')).toEqual({ columnId: 'a', direction: 'none' })
  })

  it('starts ascending on another column', () => {
    expect(nextSort({ columnId: 'a', direction: 'descending' }, 'b')).toEqual({ columnId: 'b', direction: 'ascending' })
  })

  it('marks only the sorted column in aria-sort', () => {
    const sort = { columnId: 'a', direction: 'descending' as const }
    expect(ariaSortOf(sort, 'a')).toBe('descending')
    expect(ariaSortOf(sort, 'b')).toBe('none')
    expect(ariaSortOf(undefined, 'a')).toBe('none')
  })
})

describe('columns', () => {
  it('starts with every column shown except those marked hidden, and never hides an always-shown column', () => {
    const columns = [column('a', { alwaysShown: true, hidden: true }), column('b', { hidden: true }), column('c')]
    expect(initiallyShown(columns)).toEqual(['a', 'c'])
  })

  it('keeps the first of repeated column ids', () => {
    expect(distinctColumns([column('a'), column('b'), { ...column('a'), label: 'again' }]).map((c) => c.label)).toEqual(['a', 'b'])
  })
})

describe('change keys', () => {
  it('gives equal columns rebuilt on every render the same key, whatever their labels and cell functions', () => {
    const first = [column('a', { label: 'A', cell: () => 'x' }), column('b', { hidden: true })]
    const again = [column('a', { label: 'Renamed', cell: () => 'y' }), column('b', { hidden: true })]
    expect(columnsKey(again)).toBe(columnsKey(first))
  })

  it('changes the column key for another id, order, hidden flag or always-shown flag', () => {
    const base = columnsKey([column('a'), column('b')])
    expect(columnsKey([column('b'), column('a')])).not.toBe(base)
    expect(columnsKey([column('a'), column('c')])).not.toBe(base)
    expect(columnsKey([column('a'), column('b', { hidden: true })])).not.toBe(base)
    expect(columnsKey([column('a', { alwaysShown: true }), column('b')])).not.toBe(base)
  })

  it('gives equal filters and values the same key and changes it with the filters or the applied values', () => {
    const filters: TableFilter[] = [{ id: 'q', label: 'Query' }, { id: 'k', label: 'Kind', options: [{ value: 'a', label: 'A' }] }]
    const base = filtersKey(filters, { q: 'x' })
    expect(filtersKey(filters.map((filter) => ({ ...filter })), { q: 'x' })).toBe(base)
    expect(filtersKey(filters, { q: 'y' })).not.toBe(base)
    expect(filtersKey(filters.slice(0, 1), { q: 'x' })).not.toBe(base)
    expect(filtersKey(filters, { q: 'x', unknown: 'z' })).toBe(base)
  })
})
