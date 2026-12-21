// @vertique/ui-table — an accessible table for host-supplied data.
//
// Importing this module defines nothing. The host calls registerTable() once, then assigns columns,
// rows, filters and paging state as properties on <vertique-table> and listens for its events.

export { registerTable, TABLE_TAG } from './table.js'
export type {
  TableColumnsDetail,
  TableFilterDetail,
  TablePageDetail,
  TableRowSelectedDetail,
  TableSortDetail,
  VertiqueTableElement
} from './table.js'
export type { SortDirection, TableColumn, TableFilter, TableFilterOption, TableRow, TableSort } from './table-state.js'

// The column and row model the table is built on, for views that draw their own cells but share the
// column choice and the row identity.
export { TableModel } from './table-model.js'
export type { ModelColumn, ModelRow, TableHost, TableHostController, TableModelOptions, TableView } from './table-model.js'

declare global {
  interface HTMLElementTagNameMap {
    'vertique-table': import('./table.js').VertiqueTableElement
  }
}
