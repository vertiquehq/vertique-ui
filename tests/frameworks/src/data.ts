import { createUiContext } from '@vertique/ui-core'
import { registerForm, type FormElement } from '@vertique/ui-forms'
import { registerTable, type TableColumn, type TableRowSelectedDetail } from '@vertique/ui-table'

registerForm()
registerTable()

export const context = createUiContext({
  capabilities: [],
  request: async () => { throw Error('Unexpected request from a standalone element') },
})
export const columns: readonly TableColumn[] = [
  { id: 'name', label: 'Item', sortable: true },
  { id: 'amount', label: 'Amount' },
]
export const rows = [
  { id: 'b', name: 'Tent', amount: '120.50' },
  { id: 'a', name: 'Anchor', amount: '9.00' },
]
export const schema = {
  type: 'object',
  required: ['name', 'amount'],
  properties: {
    name: { type: 'string', title: 'Name', minLength: 3 },
    amount: { type: 'string', title: 'Amount', format: 'decimal' },
  },
}
export const values = rows.map(({ name, amount }) => ({ name, amount }))

export function indexOfRow(event: Event) {
  const { rowId, row } = (event as CustomEvent<TableRowSelectedDetail>).detail
  const index = rows.findIndex(item => item.id === rowId && item === row)
  if (index < 0) throw Error('Unexpected row selection')
  return index
}

export async function validate(form: FormElement) {
  const result = await form.validate()
  return result.valid ? JSON.stringify(result.value) : 'Invalid'
}
