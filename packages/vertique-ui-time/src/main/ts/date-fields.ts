import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { createEnglishLocale, defineElement } from '@vertique/ui-core'
import { registerCalendar, type DateFieldElement, type CalendarElement } from './index.js'
import { timeFor } from './range.js'
import { timeMessages as messages } from './messages.js'

function isDay(value: string) {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
}

class DateField extends LitElement implements DateFieldElement {
  static formAssociated = true
  static override properties = {
    context: { attribute: false }, label: {}, help: {}, error: {},
    value: { attribute: false }, defaultValue: { attribute: 'value' },
    required: { type: Boolean, reflect: true }, disabled: { type: Boolean }
  }
  declare context: DateFieldElement['context']
  get name() { return this.getAttribute('name') ?? '' }
  set name(value: string) { this.setAttribute('name', value) }
  declare label: string
  declare help: string
  private externalError = ''
  get error() { return this.externalError }
  set error(value: string) {
    this.externalError = value
    if (this.isConnected) this.validate()
  }
  private mandatory = false
  get required() { return this.mandatory }
  set required(value: boolean) {
    this.mandatory = value
    if (this.isConnected) this.validate()
  }

  get disabled() { return this.hasAttribute('disabled') }
  set disabled(value: boolean) { this.toggleAttribute('disabled', value) }
  declare defaultValue: string

  protected get timed() { return false }
  private readonly internals = this.attachInternals()
  private readonly english = createEnglishLocale()
  private get locale() { return this.context?.locale ?? this.english }
  private get time() { return timeFor(this.locale) }
  private get inactive() { return this.disabled || this.formDisabled }
  private formDisabled = false
  private unsubscribe?: () => void
  private zone = ''
  private notice = ''
  private raw = ''
  private exact = ''
  private dirty = false
  private invalid = false
  private generation = 0
  private chooser: 'closed' | 'loading' | 'open' | 'failed' = 'closed'

  constructor() {
    super()
    this.label = this.help = this.error = this.defaultValue = ''
    this.required = false
  }

  get value() { return this.exact }
  set value(value: string) {
    this.dirty = true
    this.assign(value)
    if (this.isConnected) this.validate()
  }

  private assign(value: string) {
    this.notice = ''
    this.exact = value ?? ''
    const wall = this.timed && this.exact ? this.time.wallTime(this.exact, this.locale.timeZone) : undefined
    this.raw = wall ?? this.exact
    this.invalid = !!this.exact && (this.timed ? wall === undefined : !isDay(this.raw))
    this.requestUpdate()
  }

  override connectedCallback() {
    super.connectedCallback()
    // Claim a name assigned before registration now, so a later rename wins even before first render.
    if (Object.hasOwn(this, 'name')) {
      const name = this.name
      Reflect.deleteProperty(this, 'name')
      this.name = name
    }
    this.subscribe()
    this.validate()
    this.requestUpdate()
  }

  override disconnectedCallback() {
    this.unsubscribe?.()
    this.close(false)
    super.disconnectedCallback()
  }

  private subscribe() {
    this.unsubscribe?.()
    this.unsubscribe = this.locale.subscribe(() => {
      this.syncZone()
      this.requestUpdate()
    })
    this.syncZone()
  }

  private syncZone() {
    const { timeZone } = this.locale
    if (this.timed && this.exact) {
      this.assign(this.exact)
      if (this.zone && timeZone !== this.zone) {
        this.notice = this.locale.formatMessage(messages.changedZone, { zone: timeZone })
      }
    }
    this.zone = timeZone
  }

  formDisabledCallback(disabled: boolean) {
    this.formDisabled = disabled
    this.validate()
    this.requestUpdate()
  }

  formResetCallback() {
    this.dirty = false
    this.close(false)
    this.assign(this.defaultValue)
    this.validate()
  }

  override focus() { this.shadowRoot?.querySelector('input')?.focus() }

  private get hint() {
    return this.locale.formatMessage(this.timed ? messages.dateTime : messages.date, { zone: this.locale.timeZone })
  }

  private get problem() {
    if (this.inactive) return ''
    if (!this.time.civilAvailable) return this.locale.formatMessage(messages.unavailable)
    if (this.error) return this.error
    if (this.invalid) return this.hint
    return this.required && !this.raw ? this.locale.formatMessage(messages.required) : ''
  }

  private validate() {
    const problem = this.problem
    const input = this.shadowRoot?.querySelector('input') ?? undefined
    const flags = !problem ? {} : this.error || !this.time.civilAvailable ? { customError: true }
      : this.invalid ? { badInput: true } : { valueMissing: true }
    this.internals.setValidity(flags, problem, input)
    this.internals.setFormValue(problem || this.inactive ? null : this.exact)
  }

  protected override willUpdate(changes: PropertyValues<this>) {
    if (changes.has('context') && this.isConnected) this.subscribe()
    if (changes.has('defaultValue') && !this.dirty) this.assign(this.defaultValue)
    if (this.inactive || !this.time.civilAvailable) this.close(false)
  }

  protected override updated() { this.validate() }

  private edit(value: string) {
    this.dirty = true
    this.raw = value
    this.notice = ''
    this.exact = this.timed ? this.time.toInstant(value, this.locale.timeZone) ?? '' : isDay(value) ? value : ''
    this.invalid = !!value && !this.exact
    this.validate()
    this.requestUpdate()
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  }

  private commit() {
    if (this.problem) return
    if (this.timed && this.exact) {
      const wall = this.time.wallTime(this.exact, this.locale.timeZone)
      if (wall && wall.slice(0, 16) !== this.raw.slice(0, 16)) {
        this.raw = wall
        this.notice = this.locale.formatMessage(messages.adjusted, { value: wall })
        this.requestUpdate()
      }
    }
    this.dispatchEvent(new Event('change', { bubbles: true, composed: true }))
  }

  private close(focus: boolean) {
    this.generation++
    if (this.chooser === 'closed') return
    this.chooser = 'closed'
    this.requestUpdate()
    if (focus) {
      // The grid restores its roving focus after activation. Wait until it has detached.
      const token = this.generation
      void this.updateComplete.then(() => {
        if (this.isConnected && this.generation === token) this.shadowRoot?.querySelector('button')?.focus()
      })
    }
  }

  private async toggle() {
    if (this.chooser === 'open' || this.chooser === 'loading') return this.close(true)
    const token = ++this.generation
    this.chooser = 'loading'
    this.requestUpdate()
    try {
      await registerCalendar()
      if (token !== this.generation) return
      this.chooser = 'open'
      this.requestUpdate()
      await this.updateComplete
      const grid = this.shadowRoot?.querySelector<CalendarElement>('vertique-calendar')
      if (token === this.generation) grid?.focus()
    } catch {
      if (token !== this.generation) return
      this.chooser = 'failed'
      this.requestUpdate()
    }
  }

  private choose(day: string) {
    const time = this.raw.split('T')[1] || '00:00'
    this.edit(this.timed ? day + 'T' + time : day)
    this.commit()
    this.close(true)
  }

  protected override render() {
    const locale = this.locale
    const error = this.problem
    const day = this.raw.slice(0, 10)
    const choose = locale.formatMessage(messages.choose, { label: this.label })
    return html`<div dir=${locale.direction} lang=${locale.language}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === 'Escape' && this.chooser !== 'closed') {
          e.preventDefault()
          e.stopPropagation()
          this.close(true)
        }
      }}>
      <label for="entry">${this.label}</label>
      <div class="row">
        <input id="entry" type="text" autocomplete="off" .value=${this.raw}
          ?disabled=${this.inactive || !this.time.civilAvailable} ?required=${this.required}
          aria-invalid=${String(!!error)} aria-describedby="help error"
          @input=${(event: Event) => { event.stopPropagation(); this.edit((event.target as HTMLInputElement).value) }}
          @change=${(event: Event) => { event.stopPropagation(); this.commit() }}>
        <button type="button" aria-expanded=${String(this.chooser === 'open')}
          ?disabled=${this.inactive || !this.time.civilAvailable} @click=${this.toggle}>${choose}</button>
      </div>
      <div id="help">${this.help || this.hint}</div>
      <div id="error">${error}</div>
      <div role="status">${this.notice}
        ${this.chooser === 'loading' ? locale.formatMessage(messages.loading) : nothing}
        ${this.chooser === 'failed' ? html`${locale.formatMessage(messages.failed)}
          <button type="button" @click=${() => location.reload()}>${locale.formatMessage(messages.reload)}</button>` : nothing}
      </div>
      ${this.chooser === 'open' ? html`<vertique-calendar .context=${this.context}
        .value=${isDay(day) ? day : undefined}
        @vertique-date-change=${(event: CustomEvent<{ value: string }>) => {
          event.stopPropagation()
          this.choose(event.detail.value)
        }}></vertique-calendar>` : nothing}
    </div>`
  }

  static override styles = css`
    :host { display: block; min-inline-size: 0; color: var(--vq-ink, CanvasText); font: 1rem/1.5 var(--vq-font, sans-serif) }
    label { font-weight: 600 }
    .row { display: flex; flex-wrap: wrap; gap: .5rem; margin-block: .25rem }
    input, button {
      font: inherit; color: inherit; background: var(--vq-bg, Canvas); max-inline-size: 100%; box-sizing: border-box;
      min-block-size: 2.5rem; padding: .375rem .625rem; border: 1px solid var(--vq-line-strong, currentColor);
      border-radius: var(--vq-radius, .375rem); overflow-wrap: anywhere;
    }
    input { min-inline-size: 0; flex: 1 1 25ch }
    button { cursor: pointer }
    :focus-visible { outline: 2px solid var(--vq-focus, currentColor); outline-offset: -3px }
    #error, [aria-invalid=true] { border-color: var(--vq-danger, currentColor) }
    #error { color: var(--vq-danger, currentColor) }
    vertique-calendar { max-inline-size: 24rem }
    div { overflow-wrap: anywhere }
  `
}

class DateTimeField extends DateField {
  protected override get timed() { return true }
}

export function registerDateField(): void {
  defineElement('vertique-date-field', DateField)
}

export function registerDateTimeField(): void {
  defineElement('vertique-date-time-field', DateTimeField)
}
