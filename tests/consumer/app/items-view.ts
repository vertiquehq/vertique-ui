// A table view: the server owns filtering, ordering and paging; the table only draws and reports.

import { defineView } from '@vertique/ui-core'
import { query } from '@vertique/ui-core/transport'
import type { TableColumn, TableFilter, TableRow, TableSort } from '@vertique/ui-table'

interface Page { items: TableRow[]; nextCursor?: string }

const columns: readonly TableColumn[] = [
  { id: 'name', label: 'Name', sortable: true, alwaysShown: true },
  { id: 'status', label: 'Status' },
  { id: 'owner', label: 'Owner' },
  { id: 'amount', label: 'Amount', numeric: true }
]
const filters: readonly TableFilter[] = [
  { id: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] }
]

export const itemsView = defineView({
  id: 'items',
  label: 'Items',
  requires: ['items.read'],
  icon: 'list',
  group: 'Work',
  async mount(container, context, signal) {
    // Loaded on first use: a person who never opens the view never downloads the table.
    const { registerTable } = await import('@vertique/ui-table')
    if (signal.aborted) return () => {}
    registerTable()
    const table = document.createElement('vertique-table')
    table.caption = 'Items'
    table.columns = columns
    table.filters = filters
    table.selectable = true
    let filterValues: Record<string, string> = {}
    let sort: TableSort | undefined
    const cursors: (string | undefined)[] = [undefined]
    let next: string | undefined

    async function load(): Promise<void> {
      table.busy = true
      const cursor = cursors[cursors.length - 1]
      const result = await context.transport.read<Page>({
        operation: 'items.read', method: 'GET', signal,
        path: '/items' + query({ status: filterValues['status'], sort: sort === undefined ? undefined : sort.columnId + ':' + (sort.direction === 'ascending' ? 'asc' : 'desc'), cursor })
      })
      table.busy = false
      if (signal.aborted) return
      if (result.kind !== 'ok') { table.rows = []; table.hasNext = false; return }
      next = result.data.nextCursor
      table.rows = result.data.items
      table.hasNext = next !== undefined
      table.hasPrevious = cursors.length > 1
      table.sort = sort
    }
    const reset = (): void => { cursors.length = 1 }

    table.addEventListener('vertique-table-filter', event => {
      filterValues = { ...(event as CustomEvent<{ values: Record<string, string> }>).detail.values }
      table.filterValues = filterValues
      reset()
      void load()
    })
    table.addEventListener('vertique-table-sort', event => {
      const { columnId, direction } = (event as CustomEvent<{ columnId: string; direction: TableSort['direction'] | 'none' }>).detail
      sort = direction === 'none' ? undefined : { columnId, direction }
      reset()
      void load()
    })
    table.addEventListener('vertique-table-page', event => {
      if ((event as CustomEvent<{ direction: string }>).detail.direction === 'next') cursors.push(next)
      else cursors.pop()
      void load()
    })
    table.addEventListener('vertique-table-row-selected', event => {
      const { rowId } = (event as CustomEvent<{ rowId: string }>).detail
      table.selectedId = rowId
      container.dispatchEvent(new CustomEvent('vertique-navigate', {
        bubbles: true, composed: true, detail: { view: 'edit', params: { id: rowId } }
      }))
    })
    container.replaceChildren(table)
    void load()
    return () => { table.remove() }
  }
})
