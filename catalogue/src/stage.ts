// <vq-stage>: the catalogue's own stage element (furniture, not a Vertique component).
//
// It owns one in-memory shop, one locale and any number of contexts, mounts the elements a story builds,
// and shows a panel beside them: controls that drive the shop, the events the elements raised and the
// requests they made. It uses only public package exports and the example application's shop.
//
// A story supplies a StageSpec; `staged()` builds the stage once per story and reuses it when Storybook
// renders again for a toolbar change, so the mounted elements keep their state across a theme,
// direction, language or time-zone switch.

import { html, nothing, render } from 'lit'
import { createLocaleContext, createUiContext } from '@vertique/ui-core'
import type { DisposableLocaleContext, LocaleContext, LocaleOptions, MessageDescriptor, UiContext } from '@vertique/ui-core'
import type { RawRequest, RawResponse, RequestHandler } from '@vertique/ui-core/transport'
import { createShopServer, ROLES } from '../../examples/standalone/src/shop.js'
import type { Role, ShopServer } from '../../examples/standalone/src/shop.js'
import { pseudo } from '@vertique/ui-testing'
import { choiceOf } from './locale.js'

export interface Globals {
  theme?: string
  brand?: string
  direction?: string
  language?: string
  timeZone?: string
}

/** `none` is a signed-in person who holds no shop action at all. */
export type Persona = Role | 'none'

export interface Logged { readonly method: string; readonly path: string; readonly status: number | 'aborted' | 'pending' }

export interface World {
  readonly server: ShopServer
  readonly locale: LocaleContext
  /** A context for this persona, over the shared shop. Disposed with the stage unless the story does it first. */
  session(persona?: Persona): UiContext
  /** Answer every request with this status (a failure injected between the application and the shop), or `undefined` to stop. */
  fail(status: number | undefined): void
  readonly requests: readonly Logged[]
}

export type Control =
  | { readonly kind: 'button'; readonly label: string; readonly run: () => unknown }
  | { readonly kind: 'choice'; readonly label: string; readonly options: readonly { value: string; label: string }[]; readonly value: () => string; readonly set: (value: string) => unknown }

export interface StageResult {
  readonly stage: Node | readonly Node[]
  readonly controls?: readonly Control[]
  readonly note?: string
}

export interface StageSpec {
  /** Milliseconds each shop answer takes. */
  readonly latencyMs?: number
  readonly layout?: 'stack' | 'columns'
  /** Names of bubbling events to record from anything on the stage. */
  readonly events?: readonly string[]
  build(world: World, stage: Stage): StageResult
}

export interface Stage {
  /** Run when the stage is removed from the page. */
  onCleanup(fn: () => void): void
  /** Redraw the panel after the story changed something outside the shop and the locale. */
  refresh(): void
}

interface StageLocale extends DisposableLocaleContext {
  configure(globals: Globals): Promise<void>
}

function createStageLocale(initial: Globals): StageLocale {
  const listeners = new Set<() => void>()
  let stretched = false
  const options = (globals: Globals): LocaleOptions => {
    const choice = choiceOf(globals.language)
    stretched = choice.value === 'pseudo'
    const direction = globals.direction === 'ltr' || globals.direction === 'rtl' ? globals.direction : undefined
    return {
      languages: [...choice.languages],
      formatLocale: choice.formatLocale,
      timeZone: globals.timeZone ?? 'UTC',
      ...(direction === undefined ? {} : { direction })
    }
  }
  const real = createLocaleContext(options(initial))
  real.subscribe(() => listeners.forEach(listener => listener()))
  return {
    get language() { return real.language },
    get direction() { return real.direction },
    get timeZone() { return real.timeZone },
    formatMessage: (descriptor, values) => real.formatMessage(stretch(descriptor, stretched), values),
    formatRich: (descriptor, values, tags) => real.formatRich(stretch(descriptor, stretched), values, tags),
    list: (items, options) => real.list(items, options),
    relativeTime: (value, unit, options) => real.relativeTime(value, unit, options),
    date: value => real.date(value),
    number: value => real.number(value),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    update: settings => real.update(settings),
    dispose() { real.dispose(); listeners.clear() },
    async configure(globals) {
      await real.update(options(globals))
      listeners.forEach(listener => listener())
    }
  }
}

/** The pseudo language stretches the English source; a precompiled source is left as it is. */
function stretch(descriptor: MessageDescriptor, stretched: boolean): MessageDescriptor {
  return stretched && typeof descriptor.defaultMessage === 'string'
    ? { ...descriptor, defaultMessage: pseudo(descriptor.defaultMessage) }
    : descriptor
}

function brief(value: unknown): string {
  if (value === null || typeof value !== 'object') return String(value)
  return Object.entries(value as Record<string, unknown>).slice(0, 4)
    .map(([key, member]) => `${key}=${typeof member === 'object' ? '…' : String(member).slice(0, 40)}`).join(' ')
}

export class StageElement extends HTMLElement {
  #spec: StageSpec | undefined
  #globals: Globals = {}
  #started = false
  #cleanups: Array<() => void> = []
  #contexts: UiContext[] = []
  #events: { name: string; detail: string }[] = []
  #requests: Logged[] = []
  #locale: StageLocale | undefined
  #result: StageResult | undefined
  #panel: HTMLElement | undefined
  #scheduled = false
  #failure: number | undefined

  init(spec: StageSpec, globals: Globals): void {
    if (this.#spec) return
    this.#spec = spec
    this.#globals = globals
    this.classList.add('vqs')
    this.setAttribute('data-layout', spec.layout ?? 'stack')
    this.#applyGlobals()
    if (this.isConnected) this.#start()
  }

  /** Called when Storybook renders the same story again with other toolbar values. */
  configure(globals: Globals): void {
    this.#globals = globals
    this.#applyGlobals()
    void this.#locale?.configure(globals)
    this.#schedule()
  }

  connectedCallback(): void {
    if (this.#spec && !this.#started) this.#start()
  }

  disconnectedCallback(): void {
    // A renderer that re-attaches the same node does so synchronously. Dispose only when it stays out.
    queueMicrotask(() => { if (!this.isConnected) this.#dispose() })
  }

  #applyGlobals(): void {
    const { theme, brand, language, direction } = this.#globals
    this.setAttribute('data-brand', brand === 'ember' ? 'ember' : 'vertique')
    if (theme === 'dark' || theme === 'light') this.setAttribute('data-theme', theme)
    else this.removeAttribute('data-theme')
    const choice = choiceOf(language)
    this.setAttribute('lang', choice.value === 'pseudo' ? 'en' : choice.value)
    this.setAttribute('dir', direction === 'rtl' || direction === 'ltr' ? direction : choice.value === 'ar' ? 'rtl' : 'ltr')
  }

  #start(): void {
    const spec = this.#spec as StageSpec
    this.#started = true
    const locale = createStageLocale(this.#globals)
    this.#locale = locale
    const server = createShopServer({ actions: () => new Set() })
    const requestFor = (persona: Persona): RequestHandler => {
      // The shop checks this person's actions on every request, so a story shows real refusals.
      const handler = server.as(persona === 'none' ? new Set() : new Set(ROLES[persona]))
      return async (raw: RawRequest): Promise<RawResponse> => {
        const entry: { method: string; path: string; status: Logged['status'] } = { method: raw.method, path: raw.path, status: 'pending' }
        this.#requests.push(entry)
        if (this.#requests.length > 30) this.#requests.shift()
        this.#schedule()
        if (spec.latencyMs) await new Promise(resolve => setTimeout(resolve, spec.latencyMs))
        if (raw.signal?.aborted) { entry.status = 'aborted'; this.#schedule(); return { status: 499, text: '' } }
        const answer = this.#failure === undefined ? await handler(raw) : { status: this.#failure, text: '' }
        entry.status = answer.status
        this.#schedule()
        return answer
      }
    }
    const world: World = {
      server,
      locale,
      session: (persona = 'manager') => {
        const context = createUiContext({ request: requestFor(persona), capabilities: persona === 'none' ? [] : ROLES[persona], locale })
        this.#contexts.push(context)
        return context
      },
      fail: status => { this.#failure = status; this.#schedule() },
      get requests() { return requests() }
    }
    const requests = (): readonly Logged[] => this.#requests
    const stage: Stage = { onCleanup: fn => { this.#cleanups.push(fn) }, refresh: () => this.#schedule() }

    const surface = document.createElement('main')
    surface.className = 'vqs-stage'
    surface.setAttribute('aria-label', 'Component under test')
    this.#panel = document.createElement('aside')
    this.#panel.className = 'vqs-panel'
    this.#panel.setAttribute('aria-label', 'Application')
    this.append(surface, this.#panel)

    for (const name of spec.events ?? []) {
      const handler = (event: Event): void => {
        this.#events.push({ name: event.type, detail: brief((event as CustomEvent).detail) })
        if (this.#events.length > 40) this.#events.shift()
        this.#schedule()
      }
      surface.addEventListener(name, handler)
      this.#cleanups.push(() => surface.removeEventListener(name, handler))
    }

    this.#result = spec.build(world, stage)
    surface.append(...(Array.isArray(this.#result.stage) ? this.#result.stage : [this.#result.stage as Node]))
    this.#renderPanel()
    void locale.configure(this.#globals)
  }

  #schedule(): void {
    if (this.#scheduled || !this.#started) return
    this.#scheduled = true
    queueMicrotask(() => { this.#scheduled = false; if (this.#started) this.#renderPanel() })
  }

  #renderPanel(): void {
    if (!this.#panel || !this.#result) return
    const controls = this.#result.controls ?? []
    const recent = this.#requests.slice(-8).reverse()
    render(html`
      <h3>Application</h3>
      ${this.#result.note ? html`<p class="vqs-note">${this.#result.note}</p>` : nothing}
      ${controls.length === 0 ? nothing : html`
        <fieldset class="vqs-controls">
          <legend>Drive the shop</legend>
          ${controls.map(control => control.kind === 'button'
            ? html`<button type="button" @click=${() => { void Promise.resolve(control.run()).finally(() => this.#schedule()) }}>${control.label}</button>`
            : html`<label>${control.label}
                <select @change=${(event: Event) => { void Promise.resolve(control.set((event.target as HTMLSelectElement).value)).finally(() => this.#schedule()) }}>
                  ${control.options.map(option => html`<option value=${option.value} ?selected=${control.value() === option.value}>${option.label}</option>`)}
                </select></label>`)}
        </fieldset>`}
      <h4>Recorded events</h4>
      <ol class="vqs-events" aria-label="Recorded events">
        ${this.#events.length === 0 ? html`<li class="vqs-muted">None yet</li>` : this.#events.slice(-8).map(entry => html`<li><code>${entry.name}</code> ${entry.detail}</li>`)}
      </ol>
      <h4>Requests</h4>
      <ol class="vqs-requests" aria-label="Requests, newest first">
        ${recent.length === 0 ? html`<li class="vqs-muted">None yet</li>` : recent.map(row => html`<li><code>${row.method} ${row.path}</code> <span class="vqs-muted">${row.status}</span></li>`)}
      </ol>`, this.#panel)
  }

  #dispose(): void {
    if (!this.#started) return
    this.#started = false
    for (const cleanup of this.#cleanups.splice(0).reverse()) {
      try { cleanup() } catch { /* a failing cleanup must not stop the others */ }
    }
    for (const context of this.#contexts) context.dispose()
    this.#locale?.dispose()
    this.replaceChildren()
    this.dispatchEvent(new CustomEvent('vqs-disposed'))
  }
}

export function registerStage(): void {
  if (!customElements.get('vq-stage')) customElements.define('vq-stage', StageElement)
}

const stages = new Map<string, StageElement>()

export interface StoryRenderContext { readonly id: string; readonly globals: Record<string, unknown> }

function pick(globals: Record<string, unknown>): Globals {
  const text = (key: string): string | undefined => (typeof globals[key] === 'string' ? (globals[key] as string) : undefined)
  const result: Globals = {}
  for (const key of ['theme', 'brand', 'direction', 'language', 'timeZone'] as const) {
    const value = text(key)
    if (value !== undefined) result[key] = value
  }
  return result
}

/** Returns a Storybook render function that builds the stage once per story. */
export function staged(spec: StageSpec): (args: unknown, context: StoryRenderContext) => HTMLElement {
  return (_args, context) => {
    registerStage()
    const globals = pick(context.globals)
    const cached = stages.get(context.id)
    if (cached?.isConnected) {
      cached.configure(globals)
      return cached
    }
    const stage = document.createElement('vq-stage') as StageElement
    stages.set(context.id, stage)
    stage.addEventListener('vqs-disposed', () => { if (stages.get(context.id) === stage) stages.delete(context.id) }, { once: true })
    stage.init(spec, globals)
    return stage
  }
}
