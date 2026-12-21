import { columns, context, indexOfRow, rows, schema, validate, values } from './data.js'

const app = document.querySelector('main')!
const log = document.createElement('output')
const result = document.createElement('output')
result.id = 'result'
log.id = 'events'
let selected = 0
let count = 0
const button = (text: string, click: () => void) => {
  const node = document.createElement('button')
  node.textContent = text
  node.onclick = click
  return node
}
const panel = document.createElement('section')
function mount() {
  app.dataset.dirty = 'false'
  const table = document.createElement('vertique-table')
  const form = document.createElement('vertique-form')
  Object.assign(table, { context, caption: 'Items', columns, rows, selectable: true })
  Object.assign(form, { context, schema })
  function update() {
    table.selectedId = rows[selected].id
    form.values = values[selected]
    log.textContent = String(count)
  }
  table.addEventListener('vertique-table-row-selected', event => {
    const next = indexOfRow(event)
    if (next !== selected) result.textContent = ''
    selected = next
    count++
    update()
  })
  form.addEventListener('vertique-form-dirty', event => {
    app.dataset.dirty = String((event as CustomEvent).detail.dirty)
  })
  update()
  panel.replaceChildren(table, form, button('Validate', async () => { result.textContent = await validate(form) }))
}
app.append(button('Toggle editor', () => {
  result.textContent = ''
  if (panel.childElementCount) panel.replaceChildren()
  else mount()
}), log, result, panel)
mount()
