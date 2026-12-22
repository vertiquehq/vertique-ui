<script lang="ts">
  import type { FormElement } from '@vertique/ui-forms'
  import type {} from '@vertique/ui-forms/svelte'
  import type {} from '@vertique/ui-table/svelte'
  import { columns, context, indexOfRow, rows, schema, validate, values } from './data.js'

  let editor = $state<FormElement>()
  let mounted = $state(true)
  let index = $state(0)
  let events = $state(0)
  let dirty = $state(false)
  let result = $state('')

  function toggle() {
    result = ''
    dirty = false
    mounted = !mounted
  }

  function select(event: Event) {
    const next = indexOfRow(event)
    if (next !== index) result = ''
    index = next
    events++
  }
</script>

<button onclick={toggle}>Toggle editor</button>
<output id="events">{events}</output>
<output id="result">{result}</output>
{#if mounted}
  <section data-dirty={dirty}>
    <vertique-table {context} caption="Items" {columns} {rows} selectable={true}
      selectedId={rows[index].id} onvertique-table-row-selected={select}></vertique-table>
    <vertique-form bind:this={editor} {context} {schema} values={values[index]}
      onvertique-form-dirty={event => dirty = event.detail.dirty}></vertique-form>
    <button onclick={async () => result = await validate(editor!)}>Validate</button>
  </section>
{/if}
