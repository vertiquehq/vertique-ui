export type * from './range.js'

import type { UiContext } from '@vertique/ui-core'
import type { Bounds, Day, Field, Instant, Preset, Selection, Standard } from './range.js'

export interface CalendarElementEventMap {
  'vertique-date-change': CustomEvent<{ value: Day }>
  'vertique-range-start': CustomEvent<{ start: Day }>
  'vertique-range-change': CustomEvent<{ start: Day; end: Day }>
}

/** An inline calendar. A range includes both displayed days. */
export interface CalendarElement extends HTMLElement {
  context?: Pick<UiContext, 'locale'>
  mode: 'single' | 'range'
  value?: Day | { start: Day; end?: Day }
  min?: Day
  max?: Day
  today?: Day
  isDateDisallowed?: (day: Day) => boolean
  firstDayOfWeek?: number
  focus(): void
}

export { registerDateField, registerDateTimeField } from './date-fields.js'

/** Form-associated date editor with a live value and a separate reset value. */
export interface DateFieldElement extends HTMLElement {
  context?: UiContext
  name: string
  label: string
  help: string
  error: string
  value: string
  defaultValue: string
  required: boolean
  disabled: boolean
  focus(): void
}

export interface DateTimeFieldElement extends DateFieldElement {}

export { registerTimeRangePicker } from './time-range-picker.js'

export interface TimeRangePickerElementEventMap {
  'vertique-time-range-change': CustomEvent<{ selection: Selection; resolvedRange: Bounds }>
  'vertique-time-zone-change': CustomEvent<{ timeZone: string }>
}

/** Hosts reflect committed changes. A pending custom edit blocks outer submission. */
export interface TimeRangePickerElement extends HTMLElement {
  context: UiContext
  fields: readonly Field[]
  presets?: readonly (Standard | Preset | 'custom')[]
  defaultPreset?: string
  anyTime?: boolean
  min?: Day
  max?: Day
  fixedBounds?: Readonly<Record<string, Bounds>>
  now?: () => Instant
  firstDayOfWeek?: number
  timeZones?: readonly string[]
  selection?: Selection
  resolvedRange?: Bounds
  issues?: readonly { parameter: string; message: string }[]
  checkValidity(): boolean
  focus(): void
}

declare global {
  interface HTMLElementTagNameMap {
    'vertique-time-range-picker': TimeRangePickerElement
    'vertique-calendar': CalendarElement
    'vertique-date-field': DateFieldElement
    'vertique-date-time-field': DateTimeFieldElement
  }
  interface HTMLElementEventMap extends CalendarElementEventMap, TimeRangePickerElementEventMap {}
}

/** Fetch and register the calendar only when a host needs to show it. */
export async function registerCalendar(): Promise<void> {
  const { register } = await import('./calendar.js')
  register()
}
