// <vertique-table>: an accessible data table whose host controls the data.
//
// The host assigns the columns, the rows, the filters and the paging state as properties. The table
// shows the rows in the order it was given, never sorts, filters or slices them, and reports what the
// person does as events. The server and the host's client own queries and cursors, so no cursor ever
// reaches the table.

import { LitElement, css, html, nothing } from 'lit'
import type { PropertyValues, TemplateResult } from 'lit'
import { repeat } from 'lit/directives/repeat.js'
import { defineElement } from '@vertique/ui-core'
import type { UiContext } from '@vertique/ui-core'
import { icon, sharedStyles, withUiContext } from '@vertique/ui-components'
import { TableModel } from './table-model.js'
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
  nextSort,
  reportedFilterValues
} from './table-state.js'
import type { KeyedRow, SortDirection, TableColumn, TableFilter, TableRow, TableSort } from './table-state.js'
import { tableMessages } from './messages.js'

export const TABLE_TAG = 'vertique-table'

/** Detail of `vertique-table-filter`: the filters the person applied. A filter left empty is absent. */
export interface TableFilterDetail {
  readonly values: Readonly<Record<string, string>>
}

/** Detail of `vertique-table-sort`: the person asked for this ordering, or `none` to clear it. */
export interface TableSortDetail {
  readonly columnId: string
  readonly direction: SortDirection | 'none'
}

/** Detail of `vertique-table-page`: the person asked for the next or the previous page. */
export interface TablePageDetail {
  readonly direction: 'next' | 'previous'
}

/** Detail of `vertique-table-columns`: the columns now shown, in table order. */
export interface TableColumnsDetail {
  readonly shown: readonly string[]
}

/** Detail of `vertique-table-row-selected`: the person opened a row. */
export interface TableRowSelectedDetail {
  readonly rowId: string
  readonly row: TableRow
}

/**
 * Every event `<vertique-table>` fires. All of them bubble and cross shadow boundaries. The table never
 * changes its own rows, filters, sort or page: the host answers each event by assigning new properties.
 */
export interface VertiqueTableElementEventMap {
  /** Fires when the person applies or clears the filters, with every filter that still has a value. */
  'vertique-table-filter': CustomEvent<TableFilterDetail>
  /** Fires when the person activates a column heading, with the ordering to apply next. */
  'vertique-table-sort': CustomEvent<TableSortDetail>
  /** Fires when the person asks for another page. Never fires while `busy` or when that page does not exist. */
  'vertique-table-page': CustomEvent<TablePageDetail>
  /** Fires when the person shows or hides a column, with every column now shown. */
  'vertique-table-columns': CustomEvent<TableColumnsDetail>
  /** Fires when the person opens a row. Only rows of a `selectable` table can be opened. */
  'vertique-table-row-selected': CustomEvent<TableRowSelectedDetail>
}

/** The element as a host sees it. */
export interface VertiqueTableElement extends HTMLElement {
  /** The host's context, for the locale of the table's own texts. Optional. */
  context: UiContext | undefined
  /** The accessible name of the table. Required. */
  caption: string
  /** The columns, in table order. Equal columns rebuilt on every render keep the person's column choice. */
  columns: readonly TableColumn[]
  /** The rows to show, in the order given. The table never sorts, filters or slices them. */
  rows: readonly TableRow[]
  /** The row field that identifies a row. Defaults to `id`. */
  rowKey: string
  /** The filters to offer. */
  filters: readonly TableFilter[]
  /** The filter values the host currently applies. */
  filterValues: Readonly<Record<string, string>>
  /** The ordering the host currently applies, shown on the column headings. */
  sort: TableSort | undefined
  /** Another page follows the current one. Enables the next-page control. */
  hasNext: boolean
  /** A page precedes the current one. Enables the previous-page control. */
  hasPrevious: boolean
  /** The host is loading. The table keeps its rows, marks itself busy and ignores paging requests. */
  busy: boolean
  /** Rows open on activation. */
  selectable: boolean
  /** The id of the row to mark as current. */
  selectedId: string | undefined
}

const NO_FILTER_VALUES: Readonly<Record<string, string>> = Object.freeze({})
const NO_COLUMNS: readonly TableColumn[] = []

class VertiqueTable extends withUiContext(LitElement, host => host.requestUpdate()) {
  static override styles = [...sharedStyles(), css`
    :host { display: block; }
    .table-wrap { border: 1px solid var(--vq-line); }
    th.numeric, td.numeric { text-align: end; font-variant-numeric: tabular-nums; }
    th button.sort {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-block-size: 0;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      cursor: pointer;
    }
    th button.sort:hover { color: var(--vq-ink); }
    th[aria-sort='ascending'], th[aria-sort='descending'] { color: var(--vq-ink); }
    td button.open, th button.open {
      min-block-size: 0;
      padding: 0;
      border: 0;
      background: none;
      color: var(--vq-primary);
      font: inherit;
      text-align: start;
      text-decoration: underline;
      text-underline-offset: 0.2em;
      cursor: pointer;
    }
    tr.current > * { background: var(--vq-soft); }
    th[scope='row'] { color: var(--vq-ink); font: inherit; letter-spacing: normal; text-transform: none; white-space: normal; }
    .filters { display: flex; flex-wrap: wrap; align-items: end; gap: 0.75rem; margin: 0; }
    .filters .field { min-inline-size: min(100%, 12rem); }
    .columns { position: relative; }
    .columns summary { cursor: pointer; min-block-size: 2rem; display: inline-flex; align-items: center; }
    .columns fieldset { margin: 0.5rem 0 0; padding: 0; border: 0; min-inline-size: 0; display: flex; flex-wrap: wrap; gap: 0.375rem 1rem; }
    .columns label { display: inline-flex; align-items: center; gap: 0.375rem; min-block-size: 2rem; }
    .pager { justify-content: space-between; }
    @media (forced-colors: active) { .table-wrap { border-color: CanvasText; } tr.current > * { outline: 2px solid Highlight; outline-offset: -2px; } }
  `]
  static override properties = {
    context: { attribute: false, noAccessor: true },
    caption: { type: String },
    columns: { attribute: false },
    rows: { attribute: false },
    rowKey: { type: String, attribute: 'row-key' },
    filters: { attribute: false },
    filterValues: { attribute: false },
    sort: { attribute: false },
    hasNext: { type: Boolean, attribute: 'has-next' },
    hasPrevious: { type: Boolean, attribute: 'has-previous' },
    busy: { type: Boolean },
    selectable: { type: Boolean },
    selectedId: { type: String, attribute: 'selected-id' }
  }

  declare caption: string
  declare columns: readonly TableColumn[]
  declare rows: readonly TableRow[]
  declare rowKey: string
  declare filters: readonly TableFilter[]
  declare filterValues: Readonly<Record<string, string>>
  declare sort: TableSort | undefined
  declare hasNext: boolean
  declare hasPrevious: boolean
  declare busy: boolean
  declare selectable: boolean
  declare selectedId: string | undefined

  readonly #model: TableModel<KeyedRow, string>
  #keyed: readonly KeyedRow[] = []
  #columns: readonly TableColumn[] = NO_COLUMNS
  #columnsKey = ''
  #filtersKey = ''
  #filters: readonly TableFilter[] = []
  #draft: Record<string, string> = {}
  #columnsOpen = false

  constructor() {
    super()
    this.caption = ''
    this.columns = NO_COLUMNS
    this.rows = []
    this.rowKey = 'id'
    this.filters = []
    this.filterValues = NO_FILTER_VALUES
    this.sort = undefined
    this.hasNext = false
    this.hasPrevious = false
    this.busy = false
    this.selectable = false
    this.selectedId = undefined
    this.#model = new TableModel<KeyedRow, string>(this, { columns: [], shown: [], rowId: (item) => item.id })
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    if (changed.has('columns')) {
      this.#columns = distinctColumns(Array.isArray(this.columns) ? this.columns : NO_COLUMNS)
      // Equal columns rebuilt by the host on every render keep the person's column choice.
      const key = columnsKey(this.#columns)
      if (key !== this.#columnsKey) {
        this.#columnsKey = key
        this.#model.reconfigure({
          columns: this.#columns.map((column) => ({ id: column.id, alwaysShown: column.alwaysShown === true })),
          shown: initiallyShown(this.#columns),
          rowId: (item) => item.id
        })
      }
    }
    if (changed.has('rows') || changed.has('rowKey')) {
      this.#keyed = keyRows(Array.isArray(this.rows) ? this.rows : [], this.rowKey || 'id')
    }
    if (changed.has('filters') || changed.has('filterValues')) {
      this.#filters = distinctFilters(Array.isArray(this.filters) ? this.filters : [])
      // Equal filters and values rebuilt by the host on every render keep what the person has typed.
      const key = filtersKey(this.#filters, this.filterValues)
      if (key !== this.#filtersKey) {
        this.#filtersKey = key
        this.#draft = draftFrom(this.#filters, this.filterValues)
      }
    }
  }

  // ----- intent -------------------------------------------------------------------------------

  /** Fires an event of the public event map. The name decides the detail type. */
  #fire<K extends keyof VertiqueTableElementEventMap>(name: K, detail: VertiqueTableElementEventMap[K]['detail']): void {
    this.emit(name, detail)
  }

  #apply(event: Event): void {
    event.preventDefault()
    this.#fire('vertique-table-filter', { values: reportedFilterValues(this.#filters, this.#draft) })
  }

  #clear(): void {
    this.#draft = draftFrom(this.#filters, undefined)
    this.requestUpdate()
    this.#fire('vertique-table-filter', { values: {} })
  }

  #edit(id: string, value: string): void {
    this.#draft = { ...this.#draft, [id]: value }
    this.requestUpdate()
  }

  #sort(columnId: string): void {
    this.#fire('vertique-table-sort', nextSort(this.sort, columnId))
  }

  #page(direction: 'next' | 'previous'): void {
    const allowed = direction === 'next' ? this.hasNext : this.hasPrevious
    if (allowed && !this.busy) {
      this.#fire('vertique-table-page', { direction })
    }
  }

  #toggleColumn(id: string, shown: boolean): void {
    this.#model.setShown(id, shown)
    this.#fire('vertique-table-columns', { shown: this.#model.shownIds() })
  }

  #open(item: KeyedRow): void {
    this.#fire('vertique-table-row-selected', { rowId: item.id, row: item.row })
  }

  // ----- render -------------------------------------------------------------------------------

  protected override render(): TemplateResult {
    const view = this.#model.view(this.#keyed)
    const byId = new Map(this.#columns.map((column) => [column.id, column]))
    const shown = view.columns.map((id) => byId.get(id)).filter((column): column is TableColumn => column !== undefined)
    return html`
      <div class="stack" part="table">
        ${this.#filterForm()}
        ${this.#columnChooser()}
        ${this.#table(view.rows, shown)}
        ${this.#pager(view.rows.length)}
      </div>`
  }

  #filterForm(): TemplateResult | typeof nothing {
    if (this.#filters.length === 0) {
      return nothing
    }
    return html`<form class="filters" role="search" aria-label=${this.formatMessage(tableMessages.filtersLabel, { table: this.caption })} @submit=${(event: Event) => this.#apply(event)}>
      ${this.#filters.map((filter) => this.#filterField(filter))}
      <div class="actions">
        <button type="submit" class="primary">${icon('search')}${this.formatMessage(tableMessages.filtersApply)}</button>
        <button type="button" @click=${() => this.#clear()}>${this.formatMessage(tableMessages.filtersClear)}</button>
      </div>
    </form>`
  }

  #filterField(filter: TableFilter): TemplateResult {
    const id = `filter-${filter.id}`
    const value = this.#draft[filter.id] ?? ''
    if (filterKind(filter) === 'select') {
      return html`<div class="field"><label for=${id}>${filter.label}</label>
        <select id=${id} .value=${value} @change=${(event: Event) => this.#edit(filter.id, (event.target as HTMLSelectElement).value)}>
          <option value="" ?selected=${value === ''}>${this.formatMessage(tableMessages.filtersAny)}</option>
          ${(filter.options ?? []).map((option) => html`<option value=${option.value} ?selected=${option.value === value}>${option.label}</option>`)}
        </select></div>`
    }
    return html`<div class="field"><label for=${id}>${filter.label}</label>
      <input id=${id} type="text" autocomplete="off" .value=${value} @input=${(event: Event) => this.#edit(filter.id, (event.target as HTMLInputElement).value)}></div>`
  }

  #columnChooser(): TemplateResult | typeof nothing {
    const choices = this.#columns.filter((column) => this.#model.canHide(column.id))
    if (choices.length === 0) {
      return nothing
    }
    return html`<details class="columns" ?open=${this.#columnsOpen} @toggle=${(event: Event) => { this.#columnsOpen = (event.target as HTMLDetailsElement).open }}>
      <summary>${this.formatMessage(tableMessages.columnsSummary)}</summary>
      <fieldset>
        <legend class="sr-only">${this.formatMessage(tableMessages.columnsLegend)}</legend>
        ${choices.map((column) => html`<label><input type="checkbox" .checked=${this.#model.isShown(column.id)} @change=${(event: Event) => this.#toggleColumn(column.id, (event.target as HTMLInputElement).checked)}>${column.label}</label>`)}
      </fieldset>
    </details>`
  }

  #table(rows: readonly { readonly id: string; readonly item: KeyedRow; readonly cells: readonly string[] }[], shown: readonly TableColumn[]): TemplateResult {
    if (this.#columns.length === 0) {
      return html``
    }
    return html`
      <div class="table-wrap scroll" tabindex="0" role="region" aria-label=${this.formatMessage(tableMessages.region, { table: this.caption })} aria-busy=${this.busy ? 'true' : 'false'}>
        <table>
          <caption class="sr-only">${this.caption}</caption>
          <thead><tr>${shown.map((column) => this.#heading(column))}</tr></thead>
          <tbody>${repeat(rows, (row) => row.id, (row) => this.#row(row.item, shown))}</tbody>
        </table>
      </div>
      ${rows.length === 0 && !this.busy ? html`<p class="empty">${this.formatMessage(tableMessages.empty)}</p>` : nothing}`
  }

  #heading(column: TableColumn): TemplateResult {
    const numeric = column.numeric === true ? 'numeric' : ''
    if (column.sortable !== true) {
      return html`<th scope="col" class=${numeric}>${column.label}</th>`
    }
    const direction = ariaSortOf(this.sort, column.id)
    return html`<th scope="col" class=${numeric} aria-sort=${direction}>
      <button type="button" class="sort" @click=${() => this.#sort(column.id)}>${column.label}${direction === 'none' ? nothing : icon(direction === 'ascending' ? 'arrow-up' : 'arrow-down')}</button>
    </th>`
  }

  #row(item: KeyedRow, shown: readonly TableColumn[]): TemplateResult {
    const current = this.selectedId !== undefined && this.selectedId === item.id
    return html`<tr class=${current ? 'current' : ''}>${shown.map((column, index) => this.#cell(item, column, index === 0, current))}</tr>`
  }

  #cell(item: KeyedRow, column: TableColumn, first: boolean, current: boolean): TemplateResult {
    const text = cellText(item.row, column)
    const numeric = column.numeric === true ? 'numeric' : ''
    if (!first) {
      return html`<td class=${numeric}>${text}</td>`
    }
    const body = this.selectable
      ? html`<button type="button" class="open" aria-current=${current ? 'true' : 'false'} @click=${() => this.#open(item)}><bdi>${text}</bdi></button>`
      : html`<bdi>${text}</bdi>`
    return html`<th scope="row" class=${numeric}>${body}</th>`
  }

  #pager(count: number): TemplateResult | typeof nothing {
    if (this.#columns.length === 0) {
      return nothing
    }
    const previous = this.hasPrevious && !this.busy
    const next = this.hasNext && !this.busy
    return html`<nav class="toolbar pager" aria-label=${this.formatMessage(tableMessages.pagerLabel, { table: this.caption })}>
      <span class="muted" role="status">${this.formatMessage(tableMessages.pagerCount, { count })}</span>
      <span class="actions">
        <button type="button" aria-disabled=${previous ? 'false' : 'true'} @click=${() => this.#page('previous')}>${icon('chevron-left')}${this.formatMessage(tableMessages.pagerPrevious)}</button>
        <button type="button" aria-disabled=${next ? 'false' : 'true'} @click=${() => this.#page('next')}>${this.formatMessage(tableMessages.pagerNext)}${icon('chevron-right')}</button>
      </span>
    </nav>`
  }
}

/** Registers `<vertique-table>`. Importing this module defines nothing until this is called. */
export function registerTable(): void {
  defineElement(TABLE_TAG, VertiqueTable)
}

declare global {
  interface HTMLElementTagNameMap {
    'vertique-table': VertiqueTableElement
  }
  interface HTMLElementEventMap extends VertiqueTableElementEventMap {}
}
