import { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { FormElement } from '@vertique/ui-forms'
import type {} from '@vertique/ui-forms/react'
import type {} from '@vertique/ui-table/react'
import { columns, context, indexOfRow, rows, schema, validate, values } from './data.js'

function App() {
  const [mounted, mount] = useState(true)
  const [index, select] = useState(0)
  const [events, count] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [result, report] = useState('')
  const form = useRef<FormElement>(null)
  function toggle() {
    report('')
    setDirty(false)
    mount(!mounted)
  }
  function selected(event: Event) {
    const next = indexOfRow(event)
    if (next !== index) report('')
    select(next)
    count(n => n + 1)
  }

  return <>
    <button onClick={toggle}>Toggle editor</button>
    <output id="events">{events}</output>
    <output id="result">{result}</output>
    {mounted && <section data-dirty={dirty}>
      <vertique-table context={context} caption="Items" columns={columns} rows={rows}
        selectable selectedId={rows[index].id}
        onvertique-table-row-selected={selected} />
      <vertique-form ref={form} context={context} schema={schema} values={values[index]}
        onvertique-form-dirty={event => setDirty(event.detail.dirty)} />
      <button onClick={async () => report(await validate(form.current!))}>Validate</button>
    </section>}
  </>
}

createRoot(document.querySelector('main')!).render(<App />)
