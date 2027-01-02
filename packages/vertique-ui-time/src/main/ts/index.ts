export type * from './range.js'

import type { UiContext } from '@vertique/ui-core'
import type { Day } from './range.js'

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

declare global {
  interface HTMLElementTagNameMap {
    'vertique-calendar': CalendarElement
  }
  interface HTMLElementEventMap extends CalendarElementEventMap {}
}

/** Fetch and register the calendar only when a host needs to show it. */
export async function registerCalendar(): Promise<void> {
  const { register } = await import('./calendar.js')
  register()
}
