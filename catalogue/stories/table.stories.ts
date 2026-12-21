import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect, userEvent } from 'storybook/test'
import { registerTable } from '@vertique/ui-table'
import type { TableColumn, TableFilter, TablePageDetail, TableRow, TableSortDetail, VertiqueTableElement } from '@vertique/ui-table'
import { staged } from '../src/stage.js'
import type { World } from '../src/stage.js'
import { mount, settle, deepAll } from '../src/mount.js'

const meta = {
  title: 'Table/vertique-table',
  parameters: {
    docs: {
      description: {
        component: '`<vertique-table>` shows the rows in the order the host gave them. It never sorts, filters or slices: the server owns queries and cursors, the host assigns the result as properties and listens for what the person did (`vertique-table-sort`, `-filter`, `-page`, `-columns`, `-row-selected`). Call `registerTable()` once.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const EVENTS = ['vertique-table-sort', 'vertique-table-filter', 'vertique-table-page', 'vertique-table-columns', 'vertique-table-row-selected'] as const

const COLUMNS: readonly TableColumn[] = [
  { id: 'item', label: 'Item', alwaysShown: true },
  { id: 'customer', label: 'Customer' },
  { id: 'amount', label: 'Amount', numeric: true, sortable: true },
  { id: 'status', label: 'Status', sortable: true },
  { id: 'note', label: 'Note', hidden: true }
]

const ROWS: readonly TableRow[] = [
  { id: 'r-1', item: 'Trail jacket, size M', customer: 'Aino Salmi', amount: '129.90', status: 'Requested', note: 'Zip is stuck' },
  { id: 'r-2', item: 'Wool socks, 3 pack', customer: 'Tomas Eklund', amount: '24.00', status: 'Requested', note: '' },
  { id: 'r-3', item: 'Camp stove', customer: 'Sana Rahimi', amount: '89.50', status: 'Approved', note: 'Gas leak' }
]

const FILTERS: readonly TableFilter[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'status', label: 'Status', kind: 'select', options: [{ value: 'Requested', label: 'Requested' }, { value: 'Approved', label: 'Approved' }] }
]

function table(world: World, props: Partial<VertiqueTableElement> = {}): VertiqueTableElement {
  registerTable()
  return mount('vertique-table', { context: world.session('manager'), caption: 'Returns', columns: COLUMNS, rows: ROWS, rowKey: 'id', ...props })
}

/** Rows as supplied. Activate a row title to open it: one event, no navigation of its own. */
export const Populated: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = table(world, { selectable: true })
      element.addEventListener('vertique-table-row-selected', event => { element.selectedId = (event as CustomEvent<{ rowId: string }>).detail.rowId })
      return { stage: element }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    const open = deepAll(canvasElement, 'tbody button.open')[0] as HTMLElement
    await userEvent.click(open)
    await expect(canvasElement.querySelector('.vqs-events code')?.textContent).toBe('vertique-table-row-selected')
  }
}

/** Sorting is a request, not a reorder: the table reports the direction and keeps the rows in the order it was given. */
export const SortIsARequest: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = table(world)
      element.addEventListener('vertique-table-sort', event => {
        const { columnId, direction } = (event as CustomEvent<TableSortDetail>).detail
        element.sort = direction === 'none' ? undefined : { columnId, direction }
      })
      return { stage: element, note: 'The host here only reflects the sort state in the heading. The rows do not move, because the server owns the order.' }
    }
  })
}

/** Filters are values the person applied. The host sends them to the server and assigns the answer. */
export const Filters: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = table(world, { filters: FILTERS })
      element.addEventListener('vertique-table-filter', event => {
        element.filterValues = (event as CustomEvent<{ values: Record<string, string> }>).detail.values
      })
      return { stage: element }
    }
  })
}

/** Paging: the host holds the cursors. The table only says next or previous. */
export const Paging: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = table(world, { hasNext: true, hasPrevious: false })
      let page = 0
      element.addEventListener('vertique-table-page', event => {
        page += (event as CustomEvent<TablePageDetail>).detail.direction === 'next' ? 1 : -1
        element.rows = ROWS.map(row => ({ ...row, id: `${String(row['id'])}-p${page}` }))
        element.hasNext = page < 2
        element.hasPrevious = page > 0
      })
      return { stage: element, note: 'Three pages of the same three rows, to show the controls enable and disable.' }
    }
  })
}

/** Busy: rows stay, the table marks itself busy and ignores paging until the host is done. */
export const Busy: Story = {
  render: staged({ build: world => ({ stage: table(world, { busy: true, hasNext: true }) }) })
}

/** No rows is a state of its own, never a blank box. */
export const Empty: Story = {
  render: staged({ build: world => ({ stage: table(world, { rows: [], filters: FILTERS }) }) })
}

/** Long text wraps inside its cell. Nothing is clipped. */
export const LongText: Story = {
  render: staged({
    build: world => ({
      stage: table(world, {
        rows: [{ id: 'r-9', item: 'A very long item description that keeps going to prove that the cell wraps instead of clipping or stretching the page '.repeat(3), customer: 'Aino Salmi-Heikkinen of the Northern Coast Outfitters', amount: '1234567.89', status: 'Requested', note: '' }]
      })
    })
  })
}

/** At 320 CSS pixels the table scrolls inside its own region instead of widening the page. */
export const Narrow: Story = {
  render: staged({
    build(world) {
      const frame = document.createElement('div')
      frame.className = 'vqs-narrow'
      frame.append(table(world))
      return { stage: frame }
    }
  })
}
