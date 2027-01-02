// Selection, month paging and grid navigation adapted from Cally 0.10.1 (see NOTICE).
import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { createEnglishLocale, defineElement } from '@vertique/ui-core'
import type { CalendarElement } from './index.js'
import { timeFor, weekStart, type Day } from './range.js'
import { timeMessages as messages } from './messages.js'

// A grid date has no time zone. UTC here is a carrier for Gregorian fields only.
const dateOf = (day: Day) => new Date(day + 'T00:00:00Z')
const iso = (date: Date) => date.toISOString().slice(0, 10)
const monthOf = (day: Day) => day.slice(0, 7) + '-01'
const weekday = (day: Day) => dateOf(day).getUTCDay() || 7
const minimum = '0001-01-01'
const maximum = '9999-12-31'

function valid(day: Day): boolean {
  const date = dateOf(day)
  return day >= minimum && day <= maximum && Number.isFinite(date.getTime()) && iso(date) === day
}

function shift(day: Day, days: number, months = 0): Day {
  const date = dateOf(day)
  if (months) {
    const wanted = date.getUTCDate()
    date.setUTCMonth(date.getUTCMonth() + months, 1)
    date.setUTCDate(Math.min(wanted, daysInMonth(date)))
  }
  date.setUTCDate(date.getUTCDate() + days)
  return date.getUTCFullYear() < 1 ? minimum : date.getUTCFullYear() > 9999 ? maximum : iso(date)
}

function daysInMonth(date: Date): number {
  const end = new Date(date)
  end.setUTCMonth(end.getUTCMonth() + 1, 0)
  return end.getUTCDate()
}

// A controlled picker echoes a fresh range object after selection. Keep the live
// announcement and keyboard cursor when that echo contains the same dates.
function valueChanged(next: CalendarElement['value'], previous: CalendarElement['value']) {
  if (next && previous && typeof next === 'object' && typeof previous === 'object') {
    return next.start !== previous.start || next.end !== previous.end
  }
  return next !== previous
}

class Calendar extends LitElement implements CalendarElement {
  static override properties = {
    context: { attribute: false }, mode: {}, value: { attribute: false, hasChanged: valueChanged },
    min: {}, max: {}, today: {}, isDateDisallowed: { attribute: false }, firstDayOfWeek: { attribute: false }
  }
  declare context: CalendarElement['context']
  declare mode: CalendarElement['mode']
  declare value: CalendarElement['value']
  declare min?: Day
  declare max?: Day
  declare today?: Day
  declare isDateDisallowed?: (day: Day) => boolean
  declare firstDayOfWeek?: number

  private readonly english = createEnglishLocale()
  private get locale() { return this.context?.locale ?? this.english }
  private unsubscribe?: () => void
  private resizeFrame = 0
  private readonly observer = new ResizeObserver(([entry]) => {
    const wide = entry.contentRect.width >= 640
    cancelAnimationFrame(this.resizeFrame)
    if (this.wide === wide) return
    // A second month can change the observed height. Finish the current layout first.
    this.resizeFrame = requestAnimationFrame(() => {
      this.wide = wide
      this.reveal(this.cursor, this.hasGridFocus())
    })
  })
  private wide = false
  private cursor = minimum
  private first = minimum
  private restore = false
  private announcement = ''
  private get count() { return this.mode === 'range' && this.wide ? 2 : 1 }

  constructor() {
    super()
    this.mode = 'single'
  }

  override connectedCallback() {
    super.connectedCallback()
    this.wide = this.clientWidth >= 640
    this.observer.observe(this)
    this.subscribe()
    this.requestUpdate()
  }

  override disconnectedCallback() {
    this.unsubscribe?.()
    cancelAnimationFrame(this.resizeFrame)
    this.observer.disconnect()
    super.disconnectedCallback()
  }

  private subscribe() {
    this.unsubscribe?.()
    this.unsubscribe = this.locale.subscribe(() => {
      this.restore = this.hasGridFocus()
      this.requestUpdate()
    })
  }

  private hasGridFocus() {
    return !!this.shadowRoot?.activeElement?.hasAttribute('data-day')
  }

  private get currentDay() {
    return this.today ?? timeFor(this.locale).wallTime(new Date().toISOString(), this.locale.timeZone)?.slice(0, 10)
  }

  protected override willUpdate(changes: PropertyValues<this>) {
    if (changes.has('context') && this.isConnected) this.subscribe()
    if (changes.has('context') || changes.has('value') || changes.has('mode') || changes.has('today') || !this.hasUpdated) {
      const day = (typeof this.value === 'string' ? this.value : this.value?.start) ?? this.currentDay
      if (day && valid(day) && (!this.hasUpdated || !this.restore)) {
        this.announcement = ''
        this.cursor = day
        this.first = monthOf(day)
      }
    }
    if (this.count === 2 && this.first === '9999-12-01') this.first = '9999-11-01'
  }

  protected override updated() {
    if (!this.restore) return
    this.restore = false
    this.focus()
  }

  override focus() {
    this.shadowRoot?.querySelector<HTMLElement>('[data-day][tabindex="0"]')?.focus()
  }

  private format(options: Intl.DateTimeFormatOptions) {
    return new Intl.DateTimeFormat(this.locale.formatLocale ?? this.locale.language,
      { ...options, calendar: 'gregory', timeZone: 'UTC' })
  }

  private reveal(day: Day, focus: boolean, page = false) {
    this.cursor = day
    const month = monthOf(day)
    if (page || month < this.first) this.first = month
    else if (month > monthOf(shift(this.first, 0, this.count - 1))) {
      this.first = monthOf(shift(month, 0, 1 - this.count))
    }
    this.restore = focus
    this.announcement = ''
    this.requestUpdate()
  }

  private disallowed(day: Day) {
    return !!((this.min && day < this.min) || (this.max && day > this.max) || this.isDateDisallowed?.(day))
  }

  private activate(day: Day) {
    this.reveal(day, true)
    if (this.disallowed(day)) return
    let type: string
    if (this.mode === 'single') {
      this.value = day
      type = 'vertique-date-change'
    } else if (typeof this.value === 'object' && !this.value.end && !this.disallowed(this.value.start)) {
      const first = this.value.start
      this.value = first < day ? { start: first, end: day } : { start: day, end: first }
      type = 'vertique-range-change'
    } else {
      this.value = { start: day }
      type = 'vertique-range-start'
      this.announcement = this.locale.formatMessage(messages.chooseEnd)
    }
    const detail = typeof this.value === 'string' ? { value: day } : { ...this.value }
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }))
  }

  private navigate(event: KeyboardEvent, day: Day, start: number) {
    const rtl = this.locale.direction === 'rtl'
    const offset = (weekday(day) - start + 7) % 7
    let target: Day
    switch (event.key) {
      case 'ArrowLeft': target = shift(day, rtl ? 1 : -1); break
      case 'ArrowRight': target = shift(day, rtl ? -1 : 1); break
      case 'ArrowDown': target = shift(day, 7); break
      case 'ArrowUp': target = shift(day, -7); break
      case 'Home': target = shift(day, -offset); break
      case 'End': target = shift(day, 6 - offset); break
      case 'PageUp': target = shift(day, 0, event.shiftKey ? -12 : -1); break
      case 'PageDown': target = shift(day, 0, event.shiftKey ? 12 : 1); break
      case 'Enter':
      case ' ':
        event.preventDefault()
        this.activate(day)
        return
      default: return
    }
    event.preventDefault()
    this.reveal(target, true, event.key.startsWith('Page'))
  }

  private grid(month: Day, title: string, start: number, today: Day) {
    const short = this.format({ weekday: 'short' })
    const full = this.format({ weekday: 'long' })
    const date = this.format({ dateStyle: 'full' })
    const number = this.format({ day: 'numeric' })
    const headers = Array.from({ length: 7 }, (_, index) => dateOf(shift('2024-01-01', start - 1 + index)))
    const offset = (weekday(month) - start + 7) % 7
    const days = daysInMonth(dateOf(month))
    const rows = Array.from({ length: Math.ceil((offset + days) / 7) }, (_, row) =>
      headers.map((_, column) => {
        const index = row * 7 + column - offset
        if (index < 0 || index >= days) return html`<td role="presentation"></td>`
        const day = shift(month, index)
        const value = this.value
        const range = typeof value === 'object' ? value : undefined
        const selected = day === value || !!range && day >= range.start && day <= (range.end ?? range.start)
        const edge = day === range?.start || day === range?.end || day === value
        const disabled = this.disallowed(day)
        let label = date.format(dateOf(day))
        if (day === range?.start) label = this.locale.formatMessage(messages.start, { date: label })
        if (day === range?.end) label = this.locale.formatMessage(messages.end, { date: label })
        return html`<td role="gridcell" data-day=${day} ?data-edge=${edge} tabindex=${day === this.cursor ? 0 : -1}
          aria-label=${label} aria-selected=${String(selected)} aria-current=${day === today ? 'date' : nothing}
          aria-disabled=${disabled ? 'true' : nothing}
          @click=${() => this.activate(day)} @keydown=${(event: KeyboardEvent) => this.navigate(event, day, start)}
        >${number.format(dateOf(day))}</td>`
      }))
    return html`<section>
      <div class="title" aria-live="polite">${title}</div>
      <table role="grid" aria-label=${title} aria-multiselectable=${this.mode === 'range' ? 'true' : nothing}>
        <thead><tr>${headers.map(d => html`<th scope="col" aria-label=${full.format(d)}>${short.format(d)}</th>`)}</tr></thead>
        <tbody>${rows.map(row => html`<tr>${row}</tr>`)}</tbody>
      </table>
    </section>`
  }

  protected override render() {
    const locale = this.locale
    if (!timeFor(locale).civilAvailable) return html`<p role="status">${locale.formatMessage(messages.unavailable)}</p>`
    const today = this.currentDay
    const dates = this.value && typeof this.value === 'object' ? [this.value.start, this.value.end] : [this.value]
    let start: number
    try { start = weekStart(locale, this.firstDayOfWeek) }
    catch { start = 0 }
    if (!start || !today || this.value === null
        || (typeof this.value === 'object' && (!this.value.start || (this.value.end && this.value.end < this.value.start)))
        || [today, this.min, this.max, ...dates].some(d => d !== undefined && !valid(d))
        || (this.min && this.max && this.min > this.max)
        || (this.mode !== 'single' && this.mode !== 'range')
        || (this.value !== undefined && (this.mode === 'single') !== (typeof this.value === 'string'))) {
      return html`<p role="status">${locale.formatMessage(messages.configuration)}</p>`
    }
    const heading = this.format({ year: 'numeric', month: 'long' })
    const months = this.count === 2 ? [this.first, shift(this.first, 0, 1)] : [this.first]
    const rtl = locale.direction === 'rtl'
    const page = (step: number) => {
      const first = shift(this.first, 0, step)
      const day = shift(this.cursor, 0, step)
      this.first = monthOf(first)
      this.reveal(day, false)
    }
    return html`<div dir=${locale.direction} lang=${locale.language}>
      <div class="navigation">
        <button type="button" aria-label=${locale.formatMessage(messages.previous)}
          ?disabled=${this.first === minimum} @click=${() => page(-1)}>${rtl ? '›' : '‹'}</button>
        <button type="button" aria-label=${locale.formatMessage(messages.next)}
          ?disabled=${months.at(-1) === '9999-12-01'} @click=${() => page(1)}>${rtl ? '‹' : '›'}</button>
      </div>
      <div class="months">${months.map(month => this.grid(month, heading.format(dateOf(month)), start, today))}</div>
      <div class="announce" role="status">${this.announcement}</div>
    </div>`
  }

  static override styles = css`
    :host { display: block; min-inline-size: 0; font: 1rem/1.5 var(--vq-font, sans-serif); color: var(--vq-ink, CanvasText) }
    .navigation, .months { display: flex; justify-content: space-between; gap: .75rem }
    section { flex: 1 1 0; min-inline-size: 0 }
    .title { text-align: center; font-weight: 700; margin-block: .25rem .5rem; overflow-wrap: anywhere }
    table { inline-size: 100%; table-layout: fixed; border-spacing: 2px; text-align: center; font-variant-numeric: tabular-nums }
    th { font-size: .8125em; overflow-wrap: anywhere }
    button, [data-day] { font: inherit; color: inherit; border-radius: .375rem; cursor: pointer; min-inline-size: 24px }
    button { font-size: 1.375em; background: transparent; border: 1px solid var(--vq-line-strong, currentColor); min-inline-size: 2.5rem }
    [data-day] { height: max(28px, 2.25em); padding: 0; overflow-wrap: anywhere }
    [aria-current] { text-decoration: underline; text-underline-offset: .15em }
    [aria-selected=true] { background: var(--vq-accent-soft, light-dark(#e3f0fb, #0d2b47)); box-shadow: inset 0 -2px var(--vq-accent, currentColor) }
    [data-edge] { color: var(--vq-on-primary, light-dark(#fff, #0a0d10)); background: var(--vq-primary, light-dark(#2470b4, #46a4ec)); font-weight: 700 }
    [aria-disabled], button:disabled { text-decoration: line-through; cursor: not-allowed }
    [data-day]:hover, button:hover { outline: 1px solid currentColor; outline-offset: -2px }
    [data-day]:focus-visible, button:focus-visible { outline: 3px solid currentColor; outline-offset: -3px }
    .announce { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) }
    @media (forced-colors: active) {
      [aria-selected=true] { outline: 1px solid Highlight; outline-offset: -1px }
      [data-edge] { border: 2px solid CanvasText; background: Canvas; color: CanvasText }
      [data-day]:focus-visible { outline: 3px dashed CanvasText; outline-offset: -5px }
    }
  `
}

export function register() {
  defineElement('vertique-calendar', Calendar)
}
