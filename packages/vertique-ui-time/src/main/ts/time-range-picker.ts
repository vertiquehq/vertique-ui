import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { createEnglishLocale, defineElement } from '@vertique/ui-core'
import { registerCalendar, type TimeRangePickerElement as Picker } from './index.js'
import { timeFor, weekStart, type Bounds, type Preset, type Selection, type Standard } from './range.js'
import { timeMessages as messages } from './messages.js'

const elapsed = ['15m', '1h', '24h', '7d'] as const
const standard = [...elapsed, 'today', 'yesterday', 'week', 'lastWeek', 'month', 'lastMonth', 'year', 'custom'] as const
type Choice = Standard | 'custom' | 'any' | Preset
type Side = keyof Bounds
interface Endpoint { date: string; time: string; exact?: string; redisplayed?: boolean }
const keyOf = (item: Choice) => typeof item === 'string' ? item : item.key
const selectedKey = (item: Selection) => item.preset === 'extra' ? item.key : item.preset
const blank = (): Endpoint => ({ date: '', time: '' })

// Date arithmetic here is on Gregorian day labels only. Resolve each midnight in the chosen zone.
function nextDay(day: string): string | undefined {
  if (!/^(?!0000)\d{4}-\d\d-\d\d$/.test(day)) return
  const date = new Date(day + 'T00:00:00Z')
  if (!Number.isFinite(date.valueOf()) || !date.toISOString().startsWith(day)) return
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().split('T')[0]
}

function asSelection(field: string, choice: Choice): Selection {
  if (typeof choice !== 'string') return { field, preset: 'extra', key: choice.key }
  return choice === 'custom' ? { field, preset: choice, bounds: {} } : { field, preset: choice }
}

class TimeRangePicker extends LitElement implements Picker {
  static override properties = {
    context: { attribute: false }, fields: { attribute: false }, presets: { attribute: false },
    defaultPreset: { attribute: false }, anyTime: { attribute: false }, min: {}, max: {},
    fixedBounds: { attribute: false }, now: { attribute: false }, firstDayOfWeek: { attribute: false },
    timeZones: { attribute: false }, selection: { attribute: false }, resolvedRange: { attribute: false },
    issues: { attribute: false }
  }
  declare context: Picker['context']
  declare fields: Picker['fields']
  declare presets: Picker['presets']
  declare defaultPreset: Picker['defaultPreset']
  declare anyTime: Picker['anyTime']
  private minimum?: string
  private maximum?: string
  get min() { return this.minimum }
  set min(day: Picker['min']) {
    if (day !== this.minimum) this.resetLimits()
    this.minimum = day
  }
  get max() { return this.maximum }
  set max(day: Picker['max']) {
    if (day !== this.maximum) this.resetLimits()
    this.maximum = day
  }
  declare fixedBounds: Picker['fixedBounds']
  declare now: Picker['now']
  declare firstDayOfWeek: Picker['firstDayOfWeek']
  declare timeZones: Picker['timeZones']
  private reflected?: Selection
  get selection() { return this.reflected }
  set selection(value: Picker['selection']) {
    const previous = this.current
    this.reflected = value
    if (this.sameSelection(previous, this.current)) return
    if (this.draft) this.dismiss()
    this.preserved = value?.preset === 'custom' && this.offered && this.sameSelection(this.offered, value)
      ? { ...value.bounds } : {}
    this.offered = undefined
  }
  declare resolvedRange: Picker['resolvedRange']
  declare issues: Picker['issues']

  private readonly english = createEnglishLocale()
  private get locale() { return this.context?.locale ?? this.english }
  private get service() { return timeFor(this.locale) }
  private get zones() {
    return this.timeZones ?? [...new Set([Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC'])]
  }
  private get choices(): readonly Choice[] {
    const choices = this.presets ?? standard
    return this.anyTime ? ['any', ...choices] : choices
  }
  private get initial() { return this.choices.find(item => keyOf(item) === (this.defaultPreset ?? '24h')) }
  private get current() { return this.selection ?? asSelection(this.fields?.[0]?.key, this.initial ?? '24h') }
  private get today() { return this.service.wallTime(this.clock, this.zone)?.split('T')[0] }
  private subscription?: () => void
  private zone = ''
  // Only an applied selection and the next matching commit echo survive a zone change.
  // An uncommitted endpoint carries its own redisplay state until edited or dismissed.
  private preserved: Bounds = {}
  private offered?: Selection
  private clock = ''
  private draft?: Selection
  private editors = { from: blank(), before: blank() }
  private grid?: { start: string; end?: string }
  private dirty = false
  private attempted = false
  private notice = ''
  private generation = 0
  private calendar: 'closed' | 'loading' | 'ready' | 'failed' = 'closed'

  private message(key: keyof typeof messages, values?: Record<string, string>) {
    return this.locale.formatMessage(messages[key], values)
  }

  private sample() { this.clock = this.now ? this.now() : new Date().toISOString() }

  override connectedCallback() {
    super.connectedCallback()
    this.subscribe()
    this.requestUpdate()
  }

  override disconnectedCallback() {
    this.subscription?.()
    this.dismiss()
    super.disconnectedCallback()
  }

  private resetLimits() {
    this.preserved = {}
    this.offered = undefined
    this.editors.from.redisplayed = this.editors.before.redisplayed = false
  }

  protected override willUpdate(changes: PropertyValues<this>) {
    if (this.draft && !this.allowed(this.draft)) this.dismiss()
    if (changes.has('context') && this.isConnected) this.subscribe()
    if (!this.clock || changes.has('now')) this.sample()
  }

  private subscribe() {
    this.subscription?.()
    const sync = () => {
      const zone = this.locale.timeZone
      if (this.zone && zone !== this.zone) {
        const preserved: { from?: string; before?: string } = {}
        for (const side of ['from', 'before'] as const) {
          const applied = this.selection?.preset === 'custom' && this.selection.bounds[side]
          if (applied && (this.sameInstant(this.preserved[side], applied) || this.inLimits(side, applied))) {
            preserved[side] = applied
          }
          const editing = this.draft?.preset === 'custom' && this.endpoint(side)
          if (editing && (this.editors[side].redisplayed || this.inLimits(side, editing))) {
            this.editors[side] = { ...this.restore(editing, zone), redisplayed: true }
          }
        }
        this.preserved = preserved
        this.syncGrid()
        this.notice = this.message('changedZone', { zone })
      }
      this.zone = zone
      this.requestUpdate()
    }
    this.subscription = this.locale.subscribe(sync)
    sync()
  }

  private configured() {
    if (!this.fields?.length || !this.initial || !this.zones.length || new Set(this.zones).size !== this.zones.length ||
        (this.min !== undefined && !nextDay(this.min)) || (this.max !== undefined && !nextDay(this.max)) ||
        (this.min && this.min > (this.max ?? this.today ?? '9999-12-31'))) return false
    const keys = this.fields.map(field => field.key)
    if (new Set(keys).size !== keys.length || keys.some(key => !key?.trim()) ||
        !keys.includes(this.current.field)) return false
    const choices = this.choices.map(keyOf)
    if (new Set(choices).size !== choices.length || !choices.includes(selectedKey(this.current)) ||
        this.presets?.some(item => typeof item === 'string' && !standard.includes(item))) return false
    try {
      weekStart(this.locale, this.firstDayOfWeek)
      for (const timeZone of this.zones) {
        if (!timeZone || /^[+-]/.test(timeZone)) return false
        new Intl.DateTimeFormat('en', { timeZone })
      }
      return this.resolve({ field: this.current.field, preset: 'any' }, 'configuration').ok
    } catch { return false }
  }

  private allowed(selection: Selection) {
    return this.fields?.some(field => field.key === selection.field) &&
      this.choices.some(item => keyOf(item) === selectedKey(selection))
  }

  private inLimits(side: Side, instant: string) {
    if (!this.service.civilAvailable) return true
    const wall = this.service.wallTime(instant, this.zone)
    const max = this.max ?? this.today
    if (!wall || !max) return false
    const date = wall.slice(0, 10)
    if (this.min && date < this.min) return false
    if (date <= max) return true
    if (side !== 'before') return false
    const edge = this.service.toInstant(nextDay(max) + 'T00:00', this.zone)
    return this.sameInstant(instant, edge)
  }

  // A host can normalize an offset or trim fractional zeros when reflecting a selection.
  // Custom bounds use the wire parser even in limited mode, without sampling a new clock.
  private canonical(instant: string) {
    const result = this.service.resolveRange({
      selection: { field: 'instant', preset: 'custom', bounds: { from: instant } },
      timeZone: 'UTC', now: instant, firstDayOfWeek: 1
    })
    return result.ok ? result.range.from : undefined
  }

  private sameInstant(a?: string, b?: string) {
    if (a === b) return true
    if (!a || !b) return false
    const instant = this.canonical(a)
    return instant !== undefined && instant === this.canonical(b)
  }

  private sameSelection(a: Selection, b: Selection) {
    if (a.field !== b.field || a.preset !== b.preset) return false
    if (a.preset === 'custom' && b.preset === 'custom') {
      return this.sameInstant(a.bounds.from, b.bounds.from) && this.sameInstant(a.bounds.before, b.bounds.before)
    }
    return selectedKey(a) === selectedKey(b)
  }

  private resolve(selection: Selection, source: 'applied' | 'draft' | 'configuration') {
    if (selection.preset === 'custom') {
      for (const side of ['from', 'before'] as const) {
        const instant = selection.bounds[side]
        if (!instant) continue
        const editor = this.editors[side]
        const retained = source === 'applied' ? this.sameInstant(this.preserved[side], instant)
          : editor.redisplayed && this.sameInstant(editor.exact, instant)
        if (!retained && !this.inLimits(side, instant)) return { ok: false } as const
      }
    }
    return this.service.resolveRange({
      selection, now: this.clock, timeZone: this.zone,
      firstDayOfWeek: weekStart(this.locale, this.firstDayOfWeek),
      extras: this.choices.filter((choice): choice is Preset => typeof choice === 'object'),
      fixedBounds: source === 'configuration' ? undefined : this.fixedBounds?.[selection.field]
    })
  }

  private restore(exact?: string, zone = this.zone): Endpoint {
    if (!exact) return blank()
    const wall = this.service.wallTime(exact, zone)
    if (!wall) return { ...blank(), exact }
    const [date, time] = wall.split('T')
    return { date, time, exact }
  }

  private endpoint(side: Side) {
    const { date, time, exact } = this.editors[side]
    if (exact) return exact
    const following = nextDay(date)
    const max = this.max ?? this.today
    if (!following || !max || (this.min && date < this.min)) return
    const end = side === 'before'
    const day = end && !time ? following : date
    const instant = this.service.toInstant(day + 'T' + (time || '00:00'), this.zone)
    if (date <= max) return instant
    if (end && time && instant === this.service.toInstant(nextDay(max) + 'T00:00', this.zone)) return instant
  }

  private tentative(): Selection | undefined {
    const choice = this.draft
    if (choice?.preset !== 'custom') return choice
    const bounds: { from?: string; before?: string } = {}
    for (const side of ['from', 'before'] as const) {
      const input = this.editors[side]
      if (!input.date && !input.time && !input.exact) continue
      const value = this.endpoint(side)
      if (!value) return
      bounds[side] = value
    }
    return { ...choice, bounds }
  }

  checkValidity() {
    if (!this.configured() || (this.draft && !this.allowed(this.draft))) return false
    if (!this.draft) return this.resolve(this.current, 'applied').ok
    const selection = this.tentative()
    const valid = !!selection && this.resolve(selection, 'draft').ok
    if (!valid || this.dirty) {
      this.attempted = true
      this.requestUpdate()
      return false
    }
    return true
  }

  override focus() { this.renderRoot.querySelector('button')?.focus() }

  private outside = (event: Event) => {
    if (this.draft && !event.composedPath().includes(this)) {
      this.checkValidity()
      this.dismiss()
    }
  }

  private dismiss(restore = false) {
    document.removeEventListener('pointerdown', this.outside)
    document.removeEventListener('focusin', this.outside)
    this.generation++
    this.draft = undefined
    this.calendar = 'closed'
    this.requestUpdate()
    if (restore) this.focus()
  }

  private async toggle() {
    if (this.draft) return this.dismiss(true)
    this.sample()
    this.offered = undefined
    this.begin(this.current)
    for (const side of ['from', 'before'] as const) {
      const editor = this.editors[side]
      editor.redisplayed = !!editor.exact && this.sameInstant(editor.exact, this.preserved[side])
    }
    document.addEventListener('pointerdown', this.outside)
    document.addEventListener('focusin', this.outside)
    await this.updateComplete
    const dialog = this.renderRoot.querySelector<HTMLElement>('[role=dialog]')
    dialog?.showPopover?.()
    const first = dialog?.querySelector<HTMLInputElement>('input:checked:enabled') ??
      dialog?.querySelector<HTMLInputElement>('input[type=radio]:enabled') ?? dialog?.querySelector('button')
    first?.focus()
  }

  private begin(selection: Selection) {
    this.draft = selection
    this.dirty = this.attempted = false
    const bounds = selection.preset === 'custom' ? selection.bounds : {}
    this.editors = { from: this.restore(bounds.from), before: this.restore(bounds.before) }
    this.syncGrid()
    this.calendar = 'closed'
    const generation = ++this.generation
    if (selection.preset === 'custom' && this.service.civilAvailable) {
      this.calendar = 'loading'
      const finish = (result: 'ready' | 'failed') => {
        if (generation !== this.generation) return
        this.calendar = result
        this.requestUpdate()
      }
      void registerCalendar().then(() => finish('ready'), () => finish('failed'))
    }
    this.requestUpdate()
  }

  private syncGrid() {
    const { from, before } = this.editors
    this.grid = nextDay(from.date) ? { start: from.date, end: nextDay(before.date) ? before.date : undefined } : undefined
  }

  private edited() {
    this.dirty = true
    this.attempted = false
    this.syncGrid()
    this.requestUpdate()
    this.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
  }

  private pick(event: CustomEvent<{ start: string; end?: string }>) {
    event.stopPropagation()
    const { start, end } = event.detail
    if (!end || start !== this.editors.from.date) this.editors.from = { date: start, time: '' }
    this.editors.before = { date: end ?? '', time: '' }
    this.edited()
  }

  private describe(bounds: Bounds) {
    const wall = (value: string) => this.service.wallTime(value, this.zone) ?? value
    const from = bounds.from && wall(bounds.from)
    const before = bounds.before && wall(bounds.before)
    if (from && before) return this.message('interval', { from, before })
    if (from) return this.message('since', { from })
    return before ? this.message('before', { before }) : this.message('any')
  }

  private commit() {
    const selection = this.tentative()
    const result = selection && this.configured() && this.allowed(selection) && this.resolve(selection, 'draft')
    if (!selection || !result || !result.ok) {
      this.attempted = true
      this.requestUpdate()
      return
    }
    const notices = [this.describe(result.range)]
    if (selection.preset === 'custom') {
      for (const side of ['from', 'before'] as const) {
        const { date, time, exact } = this.editors[side]
        const instant = selection.bounds[side]
        if (exact || !instant) continue
        const local = this.service.wallTime(instant, this.zone)
        const day = side === 'before' && !time ? nextDay(date) : date
        // A gap changes the local day or clock. Temporal may omit trailing fractional zeros.
        const clock = time || '00:00'
        const expected = clock.length === 5 ? clock + ':00' : clock.slice(0, 8)
        if (local && !local.startsWith(day + 'T' + expected)) {
          notices.push(this.message('adjusted', { value: local }))
        }
      }
    }
    this.offered = selection.preset === 'custom' && this.service.civilAvailable
      ? { ...selection, bounds: { ...selection.bounds } } : undefined
    this.notice = notices.join(' ')
    this.dismiss(true)
    this.dispatchEvent(new CustomEvent('vertique-time-range-change', {
      detail: { selection, resolvedRange: result.range }, bubbles: true, composed: true
    }))
  }

  private choose(choice: Choice) {
    if (!this.draft || (choice === 'custom' && this.draft.preset === choice)) return
    this.begin(asSelection(this.draft.field, choice))
    this.edited()
    if (choice !== 'custom') this.commit()
  }

  private switchField(event: Event) {
    if (!this.draft) return
    this.begin(asSelection((event.target as HTMLSelectElement).value, this.initial!))
    this.edited()
    if (this.draft?.preset !== 'custom') this.commit()
  }

  private requestZone(event: Event) {
    const select = event.target as HTMLSelectElement
    const timeZone = select.value
    select.value = this.zone
    this.dispatchEvent(new CustomEvent('vertique-time-zone-change', {
      detail: { timeZone }, bubbles: true, composed: true
    }))
  }

  private errors(side: Side) {
    const field = this.fields.find(item => item.key === (this.draft ?? this.current).field)
    return this.issues?.filter(issue => issue.parameter === field?.[side]).map(issue => issue.message).join(' ')
  }

  private editor(side: Side, invalid: boolean) {
    const endpoint = this.editors[side]
    const issues = this.errors(side)
    const start = side === 'from'
    return html`<div>
      ${(['date', 'time'] as const).map(part => html`<label>
        ${part === 'date' ? this.message(start ? 'startDate' : 'endDate') : this.message(start ? 'startTime' : 'endTime')}
        <input type="text" .value=${endpoint[part]} aria-invalid=${String(invalid || !!issues)}
          aria-describedby=${`hint ${side}-issues${invalid ? ' invalid' : ''}`}
          @input=${(event: Event) => {
            event.stopPropagation()
            endpoint[part] = (event.target as HTMLInputElement).value
            endpoint.exact = undefined
            endpoint.redisplayed = false
            this.edited()
          }}>
      </label>`)}
      <div id=${side + '-issues'}>${issues}</div>
    </div>`
  }

  private custom(invalid: boolean) {
    if (!this.service.civilAvailable) return nothing
    return html`<div id="hint">${this.message('hint')} ${this.zone}</div>
      <div class="editors">${this.editor('from', invalid)}${this.editor('before', invalid)}</div>
      ${this.calendar === 'ready' ? html`<vertique-calendar .context=${this.context} .mode=${'range'}
        .value=${this.grid} .today=${this.today} .min=${this.min} .max=${this.max ?? this.today}
        .firstDayOfWeek=${this.firstDayOfWeek}
        @vertique-range-start=${this.pick} @vertique-range-change=${this.pick}></vertique-calendar>`
      : this.calendar === 'failed' ? html`${this.message('failed')}
        <button type="button" @click=${() => location.reload()}>${this.message('reload')}</button>`
      : this.message('loading')}`
  }

  private label(choice: Choice) { return typeof choice === 'string' ? this.message(choice) : choice.label }

  private dialog(draft: Selection) {
    const selection = this.tentative()
    const resolved = selection && this.resolve(selection, 'draft')
    const invalid = !resolved?.ok && (this.attempted || !this.dirty)
    const civil = this.service.civilAvailable
    return html`<div role="dialog" popover="manual" aria-label=${this.message('title')}
      @keydown=${(event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          this.dismiss(true)
        }
      }}>
      <div class="switches">
        ${this.fields.length > 1 ? html`<label>${this.message('field')}
          <select @change=${this.switchField}>${this.fields.map(field => html`<option .value=${field.key}
            .selected=${field.key === draft.field}>${field.label}</option>`)}</select>
        </label>` : nothing}
        ${this.zones.length > 1 ? html`<label>${this.message('zone')}
          <select @change=${this.requestZone}>${this.zones.map(zone => html`<option
            .selected=${zone === this.zone}>${zone}</option>`)}</select>
        </label>` : nothing}
      </div>
      <div class="choices" role="radiogroup" aria-label=${this.message('title')}>
        ${this.choices.map(choice => html`<label><input type="radio" name="window"
          .checked=${selectedKey(draft) === keyOf(choice)}
          ?disabled=${!civil && typeof choice === 'string' && choice !== 'any' && !elapsed.some(key => key === choice)}
          @click=${() => this.choose(choice)}>${this.label(choice)}</label>`)}
      </div>
      ${this.fixedBounds?.[draft.field] ? html`<p>${this.message('limited')}</p>` : nothing}
      ${resolved?.ok ? html`<p>${this.describe(resolved.range)} ${civil ? this.zone : ''}</p>` : nothing}
      ${invalid || this.attempted ? html`<div role="alert" id="invalid">${this.message(invalid ? 'invalid' : 'pending')}</div>` : nothing}
      ${draft.preset === 'custom' ? this.custom(invalid) : nothing}
      <div class="actions">
        <button type="button" @click=${() => this.dismiss(true)}>${this.message('cancel')}</button>
        ${draft.preset === 'custom' ? html`<button type="button" @click=${this.commit}>${this.message('apply')}</button>` : nothing}
      </div>
    </div>`
  }

  override render() {
    if (!this.configured()) return html`<div role="alert">${this.message('configuration')}</div>`
    const selection = this.current
    const field = this.fields.find(item => item.key === selection.field)!
    const label = this.label(this.choices.find(item => keyOf(item) === selectedKey(selection))!)
    const resolved = this.resolve(selection, 'applied')
    const range = this.resolvedRange ?? (resolved.ok ? resolved.range : undefined)
    return html`<button type="button" aria-expanded=${String(!!this.draft)} aria-haspopup="dialog"
      @click=${this.toggle} @focus=${() => { if (this.draft && this.matches(':focus-visible')) { this.checkValidity(); this.dismiss() } }}>
      ${this.message('title')} · ${field.label} · ${label}
      ${range ? this.describe(range) : nothing} ${this.service.civilAvailable ? this.zone : ''}
    </button>
    ${this.draft ? this.dialog(this.draft) : nothing}
    ${!this.service.civilAvailable ? html`<div>${this.message('unavailable')}</div>` : nothing}
    ${!resolved.ok ? html`<div role="alert">${this.message('invalid')}</div>` : nothing}
    ${!this.draft || this.draft.preset !== 'custom' || !this.service.civilAvailable
      ? html`<div>${this.errors('from')} ${this.errors('before')}</div>` : nothing}
    <div role="status">${this.notice}</div>`
  }

  static override styles = css`
    :host { display: inline-block; max-inline-size: 100%; color: var(--vq-ink, CanvasText);
      font: 1rem/1.5 var(--vq-font, sans-serif); overflow-wrap: anywhere }
    [role=dialog] { color: inherit; background: var(--vq-bg, Canvas); box-sizing: border-box;
      inline-size: min(100%, 46rem); max-block-size: 85dvh; padding: .75rem; overflow: auto;
      border: 1px solid var(--vq-line-strong, currentColor); border-radius: var(--vq-radius, .375rem) }
    .switches, .actions { display: flex; flex-wrap: wrap; gap: .75rem; justify-content: end }
    .editors, .choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: .5rem }
    .choices { grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr)); margin-block: .75rem }
    .choices label { display: flex; align-items: center; gap: .5rem; min-block-size: 2rem; cursor: pointer }
    .actions { margin-block-start: .75rem }
    select, input, button { font: inherit; color: inherit; background: var(--vq-bg, Canvas); box-sizing: border-box;
      max-inline-size: 100%; min-block-size: 2.5rem; border-radius: var(--vq-radius, .375rem);
      padding: .375rem .625rem; border: 1px solid var(--vq-line-strong, currentColor); overflow-wrap: anywhere }
    input[type=text] { display: block; inline-size: 100% }
    input[type=radio] { margin: 0; min-block-size: 1.5rem; min-inline-size: 1.5rem }
    .switches label { position: relative; min-inline-size: 0 }
    .switches label::after { content: ''; pointer-events: none; position: absolute; inset-inline-end: 1rem;
      inset-block-end: 1.1rem; width: .45rem; height: .45rem; transform: rotate(45deg);
      border-right: 2px solid currentColor; border-bottom: 2px solid currentColor }
    select { appearance: none; display: block; padding-inline-end: 2.5rem }
    button { cursor: pointer }
    :focus-visible { outline: 2px solid var(--vq-focus, currentColor); outline-offset: -3px }
    [role=alert], [aria-invalid=true] { border-color: var(--vq-danger, currentColor) }
  `
}

export function registerTimeRangePicker(): void {
  defineElement('vertique-time-range-picker', TimeRangePicker)
}
