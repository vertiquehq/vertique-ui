// React JSX proof. The element tags are typed only by the packed `./react` entries.
import type {} from '@vertique/ui-forms/react'
import type {} from '@vertique/ui-table/react'

export const valid = <>
  <vertique-form schema={{}} values={{}} disabled
    onvertique-form-dirty={event => { const dirty: boolean = event.detail.dirty; void dirty }}
    onvertique-form-state={event => event.detail.state} />
  <vertique-table caption="Items" selectable rows={[]} columns={[]}
    onvertique-table-page={event => event.detail.direction} />
</>

export const misspelled = <>
  {/* @ts-expect-error A misspelled property. */}
  <vertique-form schemaa={{}} />
</>

export const readOnly = <>
  {/* @ts-expect-error A read-only property is not a binding. */}
  <vertique-form dirty />
</>

export const wrongDetail = <>
  {/* @ts-expect-error The dirty detail has no such field. */}
  <vertique-form onvertique-form-dirty={event => event.detail.nope} />
</>

export const wrongTable = <>
  {/* @ts-expect-error The caption is text. */}
  <vertique-table caption={3} />
</>
