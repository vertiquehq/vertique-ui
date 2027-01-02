// Compile-time proof that the packed type entries give each host typed elements with no hand-written
// declarations. Every `@ts-expect-error` line must fail to compile, or this file fails.
import type { FormElement, FormElementEventMap, FormValidation } from '@vertique/ui-forms'
import type { VertiqueTableElement, VertiqueTableElementEventMap } from '@vertique/ui-table'
import type { TimeRangePickerElement, TimeRangePickerElementEventMap } from '@vertique/ui-time'
import type {} from '@vertique/ui-forms/svelte'
import type {} from '@vertique/ui-forms/vue'
import type {} from '@vertique/ui-table/svelte'
import type {} from '@vertique/ui-table/vue'
import type {} from '@vertique/ui-time/svelte'
import type {} from '@vertique/ui-time/vue'
import type { SvelteHTMLElements } from 'svelte/elements'
import type { GlobalComponents } from 'vue'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
const assert = <T extends true>(): T | undefined => undefined

// ---- plain TypeScript -----------------------------------------------------------------------------

export function plain(): void {
  const form = document.createElement('vertique-form')
  const table = document.createElement('vertique-table')
  const picker = document.createElement('vertique-time-range-picker')
  assert<Equal<typeof form, FormElement>>()
  assert<Equal<typeof table, VertiqueTableElement>>()
  assert<Equal<typeof picker, TimeRangePickerElement>>()
  picker.addEventListener('vertique-time-range-change', event => { picker.selection = event.detail.selection })
  // @ts-expect-error A custom selection needs bounds.
  picker.selection = { field: 'created', preset: 'custom' }

  form.addEventListener('vertique-form-dirty', event => { const dirty: boolean = event.detail.dirty; void dirty })
  // @ts-expect-error The dirty detail has no such field.
  form.addEventListener('vertique-form-dirty', event => event.detail.nope)
  form.addEventListener('vertique-form-state', event => {
    const state: 'empty' | 'void' | 'unknown' | 'unsupported' | 'ready' | 'raw' = event.detail.state
    void state
  })
  table.addEventListener('vertique-table-sort', event => { const id: string = event.detail.columnId; void id })
  // @ts-expect-error The page detail only has a direction.
  table.addEventListener('vertique-table-page', event => event.detail.page)

  const result: Promise<FormValidation> = form.validate()
  void result
  form.schema = {}
  // @ts-expect-error A misspelled property.
  form.schemaa = {}
  // @ts-expect-error A read-only property.
  form.dirty = true
  // @ts-expect-error A caption is text.
  table.caption = 3
}

// ---- Vue ------------------------------------------------------------------------------------------

type VueProps<Tag extends keyof GlobalComponents> = InstanceType<GlobalComponents[Tag]>['$props']
type VueEmit<Tag extends keyof GlobalComponents> = InstanceType<GlobalComponents[Tag]>['$emit']
export function vue(): void {
  const writable: VueProps<'vertique-form'> = { schema: {}, values: {}, disabled: true, class: 'editor' }
  void writable
  // @ts-expect-error A misspelled property.
  const misspelled: VueProps<'vertique-form'> = { schemaa: {} }
  void misspelled
  // @ts-expect-error A read-only property is not a binding.
  const readOnly: VueProps<'vertique-form'> = { dirty: true }
  void readOnly
  const tableProps: VueProps<'vertique-table'> = { caption: 'Items', selectable: true }
  void tableProps
  const timeProps: VueProps<'vertique-time-range-picker'> = { selection: { field: 'created', preset: '24h' } }
  void timeProps
  // @ts-expect-error A custom selection needs bounds.
  const missingBounds: VueProps<'vertique-time-range-picker'> = { selection: { field: 'created', preset: 'custom' } }
  void missingBounds
  // @ts-expect-error A caption is text.
  const wrongCaption: VueProps<'vertique-table'> = { caption: 3 }
  void wrongCaption

  // `$emit` is overloaded per event, so prove each event by calling it with the exact event type.
  const emit = null as unknown as VueEmit<'vertique-form'>
  emit('vertique-form-dirty', null as unknown as FormElementEventMap['vertique-form-dirty'])
  // @ts-expect-error The detail must match: `dirty` is a boolean.
  emit('vertique-form-dirty', null as unknown as CustomEvent<{ dirty: string }>)
  // @ts-expect-error The form fires no such event.
  emit('vertique-form-nope', null as unknown as CustomEvent<unknown>)
  // @ts-expect-error The payload is the whole event.
  emit('vertique-form-dirty', 1)
  const tableEmit = null as unknown as VueEmit<'vertique-table'>
  tableEmit('vertique-table-page', null as unknown as VertiqueTableElementEventMap['vertique-table-page'])
  // @ts-expect-error The page direction is `next` or `previous`.
  tableEmit('vertique-table-page', null as unknown as CustomEvent<{ direction: 'sideways' }>)
  // The component constructor keeps the element's own members typed.
  const element = null as unknown as InstanceType<GlobalComponents['vertique-form']>
  const validated: Promise<FormValidation> = element.validate()
  void validated
}

// ---- Svelte ---------------------------------------------------------------------------------------

type Tag = 'vertique-form' | 'vertique-table' | 'vertique-time-range-picker'
type SvelteHas<T extends Tag, Key extends string> = Key extends keyof SvelteHTMLElements[T] ? true : false

export function svelte(): void {
  // SvelteHTMLElements keeps a string index signature, so a misspelled attribute is not an excess
  // property error. Assert on the declared keys instead.
  assert<SvelteHas<'vertique-form', 'schema'>>()
  assert<SvelteHas<'vertique-table', 'caption'>>()
  assert<SvelteHas<'vertique-time-range-picker', 'selection'>>()
  const picker = null as unknown as SvelteHTMLElements['vertique-time-range-picker']
  assert<Equal<Parameters<NonNullable<(typeof picker)['onvertique-time-range-change']>>[0], TimeRangePickerElementEventMap['vertique-time-range-change']>>()
  // @ts-expect-error A custom selection needs bounds.
  const missingBounds: typeof picker = { selection: { field: 'created', preset: 'custom' } }
  void missingBounds
  assert<SvelteHas<'vertique-form', 'onvertique-form-dirty'>>()
  assert<SvelteHas<'vertique-form', 'class'>>()
  assert<Equal<SvelteHas<'vertique-form', 'dirty'>, false>>()
  assert<Equal<SvelteHas<'vertique-form', 'validate'>, false>>()

  const form = null as unknown as SvelteHTMLElements['vertique-form']
  assert<Equal<Parameters<NonNullable<(typeof form)['onvertique-form-dirty']>>[0], FormElementEventMap['vertique-form-dirty']>>()
  const table = null as unknown as SvelteHTMLElements['vertique-table']
  assert<Equal<Parameters<NonNullable<(typeof table)['onvertique-table-row-selected']>>[0], VertiqueTableElementEventMap['vertique-table-row-selected']>>()
}
