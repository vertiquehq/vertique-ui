// DOM-free rules of the table: what a cell says, how rows are identified, how a filter draft becomes a
// host request and which way a sort moves. The element only draws and forwards what these decide.

/** A row is any record. The table never reads a field the columns, `rowKey` or a cell function do not name. */
export type TableRow = Readonly<Record<string, unknown>>

export type SortDirection = 'ascending' | 'descending'

export interface TableColumn {
  /** Stable id, also the name of the row field a cell shows when `cell` is absent. */
  readonly id: string
  /** The visible, already translated heading. */
  readonly label: string
  /** The column can never be hidden. */
  readonly alwaysShown?: boolean
  /** The column starts hidden. Ignored when `alwaysShown` is set. */
  readonly hidden?: boolean
  /** The server can order by this column: the heading becomes a control that asks the host to sort. */
  readonly sortable?: boolean
  /** Right-align numbers. */
  readonly numeric?: boolean
  /** Text for the cell. It is drawn as text, never as markup. */
  readonly cell?: (row: TableRow) => string
}

export interface TableFilterOption {
  readonly value: string
  readonly label: string
}

export interface TableFilter {
  /** The key of the filter in the values the table reports. */
  readonly id: string
  /** The visible, already translated label. */
  readonly label: string
  /** A free-text field, or a choice of `options`. Defaults to text, or to select when options are given. */
  readonly kind?: 'text' | 'select'
  readonly options?: readonly TableFilterOption[]
}

export interface TableSort {
  readonly columnId: string
  readonly direction: SortDirection
}

/** One row with the identity it is keyed by. */
export interface KeyedRow {
  readonly id: string
  readonly row: TableRow
}

/** Text of one cell. Strings, finite numbers, booleans and bigints are shown; anything else is empty. */
export function cellText(row: TableRow, column: TableColumn): string {
  if (column.cell !== undefined) {
    try {
      const text = column.cell(row)
      return typeof text === 'string' ? text : ''
    } catch {
      return ''
    }
  }
  const value = row[column.id]
  switch (typeof value) {
    case 'string':
      return value
    case 'number':
      return Number.isFinite(value) ? String(value) : ''
    case 'boolean':
    case 'bigint':
      return String(value)
    default:
      return ''
  }
}

/**
 * Gives every row a unique key, in the order supplied. The key is the row's `rowKey` field; a row
 * without a usable key, or repeating one, gets a position-based key so that no row is dropped or merged.
 */
export function keyRows(rows: readonly TableRow[], rowKey: string): readonly KeyedRow[] {
  const seen = new Set<string>()
  return rows.map((row, index) => {
    const value = row[rowKey]
    const usable = typeof value === 'string' ? value !== '' : typeof value === 'number' && Number.isFinite(value)
    let id = usable ? String(value) : `#${index}`
    if (seen.has(id)) {
      id = `${id}#${index}`
    }
    seen.add(id)
    return { id, row }
  })
}

/** The kind a filter is drawn as. */
export function filterKind(filter: TableFilter): 'text' | 'select' {
  return filter.kind ?? (filter.options === undefined ? 'text' : 'select')
}

/** Filters with a unique id, in order. A repeated id is dropped: a later duplicate would silently shadow the first. */
export function distinctFilters(filters: readonly TableFilter[]): readonly TableFilter[] {
  const seen = new Set<string>()
  return filters.filter((filter) => (seen.has(filter.id) ? false : (seen.add(filter.id), true)))
}

/**
 * The values to report for a draft: only known filters, trimmed, with empty values left out. A select
 * keeps only a value that is one of its options.
 */
export function reportedFilterValues(filters: readonly TableFilter[], draft: Readonly<Record<string, string>>): Record<string, string> {
  const values: Record<string, string> = {}
  for (const filter of distinctFilters(filters)) {
    const raw = Object.hasOwn(draft, filter.id) ? draft[filter.id] : undefined
    const value = typeof raw === 'string' ? raw.trim() : ''
    if (value === '') {
      continue
    }
    if (filterKind(filter) === 'select' && !(filter.options ?? []).some((option) => option.value === value)) {
      continue
    }
    values[filter.id] = value
  }
  return values
}

/** The draft a form starts from: the host's current values for the filters it knows. */
export function draftFrom(filters: readonly TableFilter[], values: Readonly<Record<string, string>> | undefined): Record<string, string> {
  const draft: Record<string, string> = {}
  for (const filter of distinctFilters(filters)) {
    const value = values !== undefined && Object.hasOwn(values, filter.id) ? values[filter.id] : undefined
    draft[filter.id] = typeof value === 'string' ? value : ''
  }
  return draft
}

/** What a sort request asks for. */
export type SortRequest = { readonly columnId: string; readonly direction: SortDirection | 'none' }

/** The request a click on a sortable heading makes: ascending first, then descending, then no sort. */
export function nextSort(current: TableSort | undefined, columnId: string): SortRequest {
  if (current?.columnId !== columnId) {
    return { columnId, direction: 'ascending' }
  }
  return { columnId, direction: current.direction === 'ascending' ? 'descending' : 'none' }
}

/** The `aria-sort` value of a heading. */
export function ariaSortOf(current: TableSort | undefined, columnId: string): 'ascending' | 'descending' | 'none' {
  return current?.columnId === columnId ? current.direction : 'none'
}

/** The columns a host marks hidden at the start, in table order. Always-shown columns are never hidden. */
export function initiallyShown(columns: readonly TableColumn[]): readonly string[] {
  return distinctColumns(columns)
    .filter((column) => column.alwaysShown === true || column.hidden !== true)
    .map((column) => column.id)
}

/** Columns with a unique id, in order. */
export function distinctColumns(columns: readonly TableColumn[]): readonly TableColumn[] {
  const seen = new Set<string>()
  return columns.filter((column) => (seen.has(column.id) ? false : (seen.add(column.id), true)))
}

/** What decides the column model: ids, flags and order. A host that rebuilds equal columns on every render gets the same key. */
export function columnsKey(columns: readonly TableColumn[]): string {
  return JSON.stringify(distinctColumns(columns).map((column) => [column.id, column.alwaysShown === true, column.hidden === true]))
}

/** What decides the filter form: the filters and the values the host applies. */
export function filtersKey(filters: readonly TableFilter[], values: Readonly<Record<string, string>> | undefined): string {
  const known = distinctFilters(filters)
  const applied = draftFrom(known, values)
  return JSON.stringify(known.map((filter) => [filter.id, filterKind(filter), (filter.options ?? []).map((option) => option.value), applied[filter.id]]))
}
