<script setup lang="ts">
import { ref } from 'vue'
import type { FormElement } from '@vertique/ui-forms'
import type {} from '@vertique/ui-forms/vue'
import type {} from '@vertique/ui-table/vue'
import { columns, context, indexOfRow, rows, schema, validate, values } from './data.js'

const editor = ref<FormElement>()
const mounted = ref(true)
const index = ref(0)
const events = ref(0)
const dirty = ref(false)
const result = ref('')

function select(event: Event) {
  const next = indexOfRow(event)
  if (next !== index.value) result.value = ''
  index.value = next
  events.value++
}

function toggle() {
  result.value = ''
  dirty.value = false
  mounted.value = !mounted.value
}

async function check() {
  result.value = await validate(editor.value!)
}
</script>

<template>
  <button @click="toggle">Toggle editor</button>
  <output id="events">{{ events }}</output>
  <output id="result">{{ result }}</output>
  <section v-if="mounted" :data-dirty="dirty">
    <vertique-table :context.prop="context" caption="Items" :columns.prop="columns" :rows.prop="rows"
      :selectable.prop="true" :selectedId.prop="rows[index].id" @vertique-table-row-selected="select" />
    <vertique-form ref="editor" :context.prop="context" :schema.prop="schema" :values.prop="values[index]"
      @vertique-form-dirty="dirty = $event.detail.dirty" />
    <button @click="check">Validate</button>
  </section>
</template>
