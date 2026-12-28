import { LitElement, html, nothing, type PropertyValues, type TemplateResult } from 'lit'
import { classMap } from 'lit/directives/class-map.js'
import type { FormatMessage, UiContext, ViewDescriptor } from '@vertique/ui-core'
import { withUiContext, icon, sharedStyles } from '@vertique/ui-components'
import { renderBrand, renderNav, renderUser, trapTab, type RailView } from './console-rail.js'
import { renderState, type MainView } from './console-main.js'
import { consoleStyles } from './console-styles.js'
import { FocusReturn, deepActive } from './focus-return.js'
import { isEditableTarget, isSearchShortcut, shortcutLabel } from './keyboard.js'
import { MountController, type MountStatus } from './mount-controller.js'
import { PaletteController } from './palette-controller.js'
import {
  intentTarget, normalizeBasePath, paramsEqual, paramsToSearch, parseLocation, safeHref, sanitizeParams,
  searchToParams, validateIntents, viewPath, type Params
} from './routing.js'
import { SavedViewsController } from './saved-views-controller.js'
import type {
  ConsoleCommand, ConsoleElementEventMap, ConsoleIntent, ConsoleOverviewCard, ConsoleRoute, ConsoleRouteLimits, ConsoleSavedViewStore
} from './types.js'
import {
  OVERVIEW_ID, normalizeViews, permittedViews, resolveSelection, type Selection
} from './views.js'
import { consoleMessages } from './messages.js'

const WIDE_PX = 768
const NO_PARAMS: Params = Object.freeze({})

export class VertiqueConsole extends withUiContext(LitElement, (host, change) =>
  change ? host.requestUpdate('context', change.previous) : host.requestUpdate()) {
  static override styles = [...sharedStyles(), consoleStyles]

  static override properties = {
    context: { attribute: false, noAccessor: true },
    views: { attribute: false },
    activeView: { attribute: false },
    basePath: { attribute: false },
    userName: { attribute: false },
    workspace: { attribute: false },
    routeLimits: { attribute: false },
    params: { attribute: false },
    overview: { attribute: false },
    commands: { attribute: false },
    savedViewStore: { attribute: false },
    intents: { attribute: false },
    linkFor: { attribute: false },
    shortcuts: { attribute: false },
    _requested: { state: true },
    _invalidRoute: { state: true },
    _params: { state: true },
    _status: { state: true },
    _collapsed: { state: true },
    _drawer: { state: true },
    _announce: { state: true },
    _epoch: { state: true },
    _sessionEnded: { state: true },
    _workspaceSlotted: { state: true }
  }

  declare views: readonly ViewDescriptor[]
  declare activeView: string | undefined
  declare basePath: string | undefined
  declare userName: string | undefined
  declare workspace: string | undefined
  declare routeLimits: ConsoleRouteLimits | undefined
  declare params: Params | undefined
  declare overview: readonly ConsoleOverviewCard[] | undefined
  declare commands: readonly ConsoleCommand[] | undefined
  declare savedViewStore: ConsoleSavedViewStore | undefined
  declare intents: readonly ConsoleIntent[] | undefined
  declare linkFor: ((viewId: string) => string | undefined) | undefined
  declare shortcuts: boolean

  private declare _requested: string | undefined
  private declare _invalidRoute: boolean
  private declare _params: Params
  private declare _status: MountStatus
  private declare _collapsed: boolean
  private declare _drawer: boolean
  private declare _announce: string
  private declare _epoch: number
  private declare _sessionEnded: boolean
  private declare _workspaceSlotted: boolean

  private base: string | undefined
  private selection: Selection = { kind: 'overview' }
  private permitted: readonly ViewDescriptor[] = []
  private permittedIds: ReadonlySet<string> = new Set()
  private intentList: readonly ConsoleIntent[] = []
  private warned = new Set<string>()
  private routeRef: ConsoleRoute = { view: '', params: NO_PARAMS }
  private mountedEpoch = -1
  private mountedContext: UiContext | undefined
  private failedKey = ''
  private focusMain = false
  private readonly focusReturn = new FocusReturn()
  private announceFlip = false
  private lastSelectionKey = ''
  private contextSignal: AbortSignal | undefined
  private resizeObserver: ResizeObserver | undefined
  private intentListeners = new Map<string, (event: Event) => void>()
  private readonly mounts: MountController
  private readonly tr: FormatMessage = (descriptor, values) => this.formatMessage(descriptor, values)

  private readonly savedViews = new SavedViewsController(this, {
    focusReturn: this.focusReturn,
    formatMessage: this.tr,
    live: () => this.liveContext() !== undefined,
    routeLimits: () => this.routeLimits,
    store: () => this.savedViewStore,
    selectionId: () => this.selectionId(),
    params: () => this._params,
    say: (text) => this.say(text)
  })

  private readonly palette = new PaletteController(this, {
    focusReturn: this.focusReturn,
    formatMessage: this.tr,
    live: () => this.liveContext() !== undefined,
    permitted: () => this.permitted,
    permittedIds: () => this.permittedIds,
    saved: () => this.savedViews.items,
    routeLimits: () => this.routeLimits,
    commands: () => this.commands,
    can: (action) => this.can(action),
    selectionId: () => this.selectionId(),
    open: (view, params) => { this.navigate(view, params, { focus: true }); this.focusMain = true },
    openSaveDialog: () => this.savedViews.openDialog(),
    say: (text) => this.say(text)
  })

  constructor() {
    super()
    this.views = []
    this.shortcuts = true
    this._invalidRoute = false
    this._params = NO_PARAMS
    this._status = 'idle'
    this._collapsed = false
    this._drawer = false
    this._announce = ''
    this._epoch = 0
    this._sessionEnded = false
    this._workspaceSlotted = false
    this.mounts = new MountController({
      createContainer: () => this.createContainer(),
      attach: (container) => this.stage()?.append(container),
      detach: (container) => container.remove(),
      onStatus: (status) => {
        const container = this.mounts.container
        if (container) container.hidden = status !== 'ready'
        if (status === 'failed') this.failedKey = this.mountKey()
        this._status = status
      }
    })
  }

  // ---- lifecycle -------------------------------------------------------

  override connectedCallback(): void {
    super.connectedCallback()
    document.addEventListener('keydown', this.onDocumentKeydown)
    window.addEventListener('popstate', this.onPopState)
    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? WIDE_PX
        if (width >= WIDE_PX && this._drawer) this.closeDrawer(false)
      })
      this.resizeObserver.observe(this)
    }
    this.readLocation()
    this.savedViews.load()
  }

  override disconnectedCallback(): void {
    document.removeEventListener('keydown', this.onDocumentKeydown)
    window.removeEventListener('popstate', this.onPopState)
    this.resizeObserver?.disconnect()
    this.resizeObserver = undefined
    this.releaseContextSignal()
    this.savedViews.abort()
    this.mounts.unmount()
    this.mountedContext = undefined
    this.mountedEpoch = -1
    super.disconnectedCallback()
  }

  protected override onContextChanged(): void {
    this.releaseContextSignal()
    const signal = this.context?.signal
    this._sessionEnded = signal?.aborted === true
    if (signal && !signal.aborted) {
      this.contextSignal = signal
      signal.addEventListener('abort', this.onContextAborted, { once: true })
    }
    this.requestUpdate()
  }

  protected override onDisconnect(): void {
    this.mounts.unmount()
  }

  private readonly onContextAborted = (): void => {
    this._sessionEnded = true
    this.mounts.unmount()
  }

  private releaseContextSignal(): void {
    this.contextSignal?.removeEventListener('abort', this.onContextAborted)
    this.contextSignal = undefined
  }

  // ---- derived state ---------------------------------------------------

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed)
    if (changed.has('basePath')) {
      const normalized = this.basePath === undefined ? undefined : normalizeBasePath(this.basePath)
      if (this.basePath !== undefined && normalized === undefined) this.warnOnce('invalid-base-path', '')
      this.base = normalized
      if (this.isConnected) this.readLocation()
    }
    if (changed.has('activeView')) {
      this._requested = this.activeView
      this._invalidRoute = false
      if (!changed.has('params')) this._params = NO_PARAMS
      if (this.activeView === undefined && this.isConnected) this.readLocation()
    }
    if (changed.has('params') && this.params !== undefined) this._params = sanitizeParams(this.params, this.routeLimits)
    else if (changed.has('routeLimits')) this._params = sanitizeParams(this._params, this.routeLimits)
    if (changed.has('intents')) {
      this.intentList = validateIntents(this.intents)
      this.syncIntentListeners()
    }
    if (changed.has('views') || changed.has('context') || changed.has('_sessionEnded')) {
      const { views, issues } = normalizeViews(this.views)
      for (const issue of issues) this.warnOnce(issue.code, issue.id)
      this.permitted = this.liveContext() ? permittedViews(views, (action) => this.can(action)) : []
      this.permittedIds = new Set([OVERVIEW_ID, ...this.permitted.map((view) => view.id)])
    }
    this.selection = this._invalidRoute
      ? { kind: 'unavailable', id: '' }
      : resolveSelection(this._requested, this.permitted)
    this.noteRevocation()
    if (changed.has('context')) this.savedViews.resetSession()
    if (changed.has('savedViewStore') || changed.has('context')) this.savedViews.load()
  }

  private liveContext(): UiContext | undefined {
    return this.context && !this._sessionEnded && !this.context.signal.aborted ? this.context : undefined
  }

  private selectionId(): string | undefined {
    return this.selection.kind === 'overview' ? OVERVIEW_ID : this.selection.kind === 'view' ? this.selection.view.id : undefined
  }

  private selectionLabel(): string {
    if (this.selection.kind === 'overview') return this.formatMessage(consoleMessages.overview)
    if (this.selection.kind === 'view') return this.selection.view.label
    return this.formatMessage(consoleMessages.unavailableTitle)
  }

  private mountKey(): string {
    return `${this.selection.kind === 'view' ? this.selection.view.id : ''}|${this._epoch}`
  }

  private warnOnce(code: string, id: string): void {
    const key = `${code}:${id}`
    if (this.warned.has(key)) return
    this.warned.add(key)
    console.warn(`vertique-console: ${code}${id ? ` (${id})` : ''}`)
  }

  /** A destination that was shown and is now forbidden is announced without naming it. */
  private noteRevocation(): void {
    const key = this.selectionId() ?? `x:${this.selection.kind === 'unavailable' ? this.selection.id : ''}`
    const previous = this.lastSelectionKey
    this.lastSelectionKey = key
    if (previous !== '' && !previous.startsWith('x:') && key.startsWith('x:')) {
      this.say(this.formatMessage(consoleMessages.revoked))
      this.focusMain = true
    }
  }

  // ---- announcements and focus ----------------------------------------

  private say(text: string): void {
    this.announceFlip = !this.announceFlip
    this._announce = this.announceFlip ? text : `${text}\u00a0`
  }

  private focusMainRegion(): void {
    const main = this.renderRoot.querySelector<HTMLElement>('main')
    main?.focus({ preventScroll: true })
  }

  // ---- routing ---------------------------------------------------------

  private readonly onPopState = (): void => {
    if (this.base === undefined || this.activeView !== undefined) return
    const before = this.selectionId()
    this.readLocation()
    void this.updateComplete.then(() => {
      const after = this.selectionId()
      if (after !== undefined && after !== before) {
        this.fire('vertique-view-selected', { id: after })
        this.say(this.formatMessage(consoleMessages.opened, { name: this.selectionLabel() }))
        this.focusMainRegion()
      }
    })
  }

  /** Fires an event of the public event map. The name decides the detail type. */
  private fire<K extends keyof ConsoleElementEventMap>(name: K, detail: ConsoleElementEventMap[K]['detail']): void {
    this.emit(name, detail)
  }

  private readLocation(): void {
    if (this.base === undefined || this.activeView !== undefined) return
    const parsed = parseLocation(this.base, window.location.pathname)
    if (!parsed.inside) return
    this._invalidRoute = parsed.invalid
    this._requested = parsed.view
    this._params = searchToParams(window.location.search, this.routeLimits)
  }

  private syncHistory(): void {
    if (this.base === undefined || this.activeView !== undefined || !this.liveContext() || this._invalidRoute) return
    const id = this.selectionId()
    if (id === undefined) return
    const parsed = parseLocation(this.base, window.location.pathname)
    if (!parsed.inside) return
    const expected = `${viewPath(this.base, id)}${paramsToSearch(this._params)}`
    if (`${window.location.pathname}${window.location.search}` !== expected) window.history.replaceState(null, '', expected)
  }

  private hrefFor(id: string, params: Params = NO_PARAMS): string | undefined {
    if (this.base !== undefined) return `${viewPath(this.base, id)}${paramsToSearch(params)}`
    return Object.keys(params).length === 0 ? safeHref(this.linkFor?.(id)) : undefined
  }

  /** Moves to a permitted destination. Everything else is ignored. */
  private navigate(view: string, params: unknown = NO_PARAMS, options: { replace?: boolean; focus?: boolean } = {}): void {
    if (!this.permittedIds.has(view)) return
    const clean = sanitizeParams(params, this.routeLimits)
    const changedView = this.selectionId() !== view
    if (!changedView && paramsEqual(clean, this._params)) { this.closeDrawer(false); return }
    this._requested = view
    this._invalidRoute = false
    this._params = clean
    if (!changedView && this.activeView !== undefined) this.fire('vertique-params-changed', { id: view, params: clean, replace: options.replace === true })
    if (this.base !== undefined && this.activeView === undefined) {
      const url = `${viewPath(this.base, view)}${paramsToSearch(clean)}`
      if (options.replace) window.history.replaceState(null, '', url)
      else window.history.pushState(null, '', url)
    }
    if (changedView) {
      this.fire('vertique-view-selected', { id: view, params: clean })
      const label = view === OVERVIEW_ID ? this.formatMessage(consoleMessages.overview) : this.permitted.find((v) => v.id === view)?.label ?? ''
      this.say(this.formatMessage(consoleMessages.opened, { name: label }))
    }
    if (options.focus !== false && changedView) this.focusMain = true
    this.closeDrawer(false)
  }

  private syncIntentListeners(): void {
    const stage = this.stage()
    if (!stage) return
    for (const [name, listener] of this.intentListeners) stage.removeEventListener(name, listener)
    this.intentListeners.clear()
    for (const name of new Set(this.intentList.map((intent) => intent.event))) {
      const listener = (event: Event): void => {
        const detail = (event as CustomEvent).detail as unknown
        for (const intent of this.intentList) {
          if (intent.event !== name) continue
          const target = intentTarget(intent, detail, this.permittedIds, this.routeLimits)
          if (target) { this.navigate(target.view, target.params); return }
        }
      }
      this.intentListeners.set(name, listener)
      stage.addEventListener(name, listener)
    }
  }

  private readonly onNavigateRequest = (event: Event): void => {
    event.stopPropagation()
    const detail = ((event as CustomEvent).detail ?? {}) as { view?: unknown; params?: unknown; replace?: unknown }
    const current = this.selectionId()
    const view = typeof detail.view === 'string' ? detail.view : current
    if (view === undefined) return
    this.navigate(view, detail.params, { replace: detail.replace === true })
  }

  // ---- mounting --------------------------------------------------------

  private stage(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('.stage')
  }

  private createContainer(): HTMLElement {
    const container = document.createElement('div')
    container.className = 'view-root'
    container.hidden = true
    Object.defineProperty(container, 'route', { get: () => this.routeRef, configurable: true })
    return container
  }

  private syncMount(): void {
    const context = this.liveContext()
    const selection = this.selection
    if (selection.kind !== 'view' || !context) {
      if (this.mounts.view) this.mounts.unmount()
      this.mountedContext = undefined
      return
    }
    const route: ConsoleRoute = { view: selection.view.id, params: this._params }
    const mounted = this.mounts.view
    const needsMount = !mounted || mounted.id !== selection.view.id || mounted.mount !== selection.view.mount || this.mountedContext !== context || this.mountedEpoch !== this._epoch
    if (needsMount) {
      if (this.failedKey === this.mountKey() && this.mountedContext === context && this.mounts.view === undefined) return
      this.mountedContext = context
      this.mountedEpoch = this._epoch
      this.routeRef = route
      this.mounts.mount(selection.view, context, context.signal)
      return
    }
    if (!paramsEqual(this.routeRef.params, route.params)) {
      this.routeRef = route
      this.mounts.container?.dispatchEvent(new CustomEvent('vertique-route-change', { detail: route }))
    }
  }

  protected override firstUpdated(): void {
    const stage = this.stage()
    stage?.addEventListener('vertique-navigate', this.onNavigateRequest)
    this.syncIntentListeners()
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed)
    this.syncMount()
    this.syncHistory()
    if (this.focusMain) {
      this.focusMain = false
      this.focusMainRegion()
    }
  }

  private readonly onDocumentKeydown = (event: KeyboardEvent): void => {
    if (!this.shortcuts || !this.isConnected) return
    const path = event.composedPath()
    const first = path[0]
    const idle = first === document.body || first === document.documentElement || first === document
    if (!path.includes(this) && !idle) return
    if (!isSearchShortcut(event, isEditableTarget(first))) return
    event.preventDefault()
    if (this.palette.isOpen) this.palette.close(true)
    else this.palette.open()
  }

  // ---- drawer / collapse ----------------------------------------------

  private openDrawer(): void {
    this.focusReturn.remember()
    this._drawer = true
    void this.updateComplete.then(() => {
      this.renderRoot.querySelector<HTMLElement>('.rail .nav-item')?.focus()
    })
  }

  private closeDrawer(restore: boolean): void {
    if (!this._drawer) return
    this._drawer = false
    if (restore) this.focusReturn.restore()
    else this.focusReturn.forget()
  }

  private onRailKeydown(event: KeyboardEvent): void {
    if (!this._drawer) return
    if (event.key === 'Escape') { event.preventDefault(); this.closeDrawer(true); return }
    if (event.key !== 'Tab') return
    const rail = this.renderRoot.querySelector<HTMLElement>('.rail')
    if (rail) trapTab(event, rail, deepActive())
  }

  // ---- rendering -------------------------------------------------------

  private railView(): RailView {
    return {
      formatMessage: this.tr,
      userName: this.userName,
      selectedId: this.selectionId(),
      params: this._params,
      permitted: this.permitted,
      permittedIds: this.permittedIds,
      saved: this.savedViews.items.map(item => ({ ...item, params: sanitizeParams(item.params, this.routeLimits) })),
      hrefFor: (id, params) => this.hrefFor(id, params),
      navigate: (id, params) => this.navigate(id, params),
      closeDrawer: () => this.closeDrawer(true)
    }
  }

  private mainView(live: boolean): MainView {
    return {
      formatMessage: this.tr,
      formatNumber: (n) => this.context?.locale.number(n) ?? String(n),
      date: (value) => this.date(value),
      can: (action) => this.can(action),
      live,
      sessionEnded: this._sessionEnded,
      selection: this.selection,
      status: this._status,
      workspace: this.workspace,
      shortcuts: this.shortcuts,
      overview: this.overview,
      permitted: this.permitted,
      permittedIds: this.permittedIds,
      saved: this.savedViews.items,
      savedState: this.savedViews.state,
      navigate: (view, params) => this.navigate(view, params),
      openSearch: () => this.palette.open(),
      removeSaved: (item) => { void this.savedViews.remove(item) },
      retry: () => { this._epoch += 1 },
      fire: (name, detail) => this.fire(name, detail)
    }
  }

  private renderBreadcrumb(): TemplateResult {
    const selection = this.selection
    const trail: string[] = []
    if (selection.kind === 'view' && selection.view.group) trail.push(selection.view.group)
    return html`<nav class="crumbs" aria-label=${this.formatMessage(consoleMessages.breadcrumb)}>
      <ol>
        ${trail.map((item) => html`<li>${item}</li>`)}
        <li aria-current="page"><h1>${this.selectionLabel()}</h1></li>
      </ol>
    </nav>`
  }

  protected override render(): TemplateResult {
    const shortcut = this.shortcuts ? shortcutLabel(typeof navigator === 'undefined' ? undefined : navigator.platform) : ''
    const live = this.liveContext() !== undefined
    const rail = this.railView()
    return html`
      <div class=${classMap({ frame: true, collapsed: this._collapsed, 'drawer-open': this._drawer })}>
        <aside class="rail" id="rail" @keydown=${(event: KeyboardEvent) => this.onRailKeydown(event)}>
          ${renderBrand(rail)}
          <div class="workspace-slot" ?hidden=${!this.workspace && !this._workspaceSlotted}><slot name="workspace" @slotchange=${(event: Event) => { this._workspaceSlotted = (event.target as HTMLSlotElement).assignedNodes().length > 0 }}>${this.workspace ? html`<span class="workspace-name">${this.workspace}</span>` : nothing}</slot></div>
          ${renderNav(rail)}
          <div class="rail-foot">
            <button class="nav-item collapse-toggle" type="button" aria-expanded=${this._collapsed ? 'false' : 'true'} @click=${() => { this._collapsed = !this._collapsed }}>
              ${icon(this._collapsed ? 'chevron-right' : 'chevron-left')}<span class="toggle-label nav-label">${this._collapsed ? this.formatMessage(consoleMessages.expand) : this.formatMessage(consoleMessages.collapse)}</span>
            </button>
            ${renderUser(rail)}
          </div>
        </aside>
        <div class="scrim" @click=${() => this.closeDrawer(true)}></div>
        <header class="top" ?inert=${this._drawer}>
          <a class="skip" href="#main" ?inert=${this._drawer} @click=${(event: Event) => { event.preventDefault(); this.focusMainRegion() }}>${this.formatMessage(consoleMessages.skip)}</a>
          <button class="icon-btn menu-button" type="button" aria-label=${this.formatMessage(consoleMessages.navOpen)} aria-controls="rail" aria-expanded=${this._drawer ? 'true' : 'false'} @click=${() => this.openDrawer()}>${icon('menu')}</button>
          ${this.renderBreadcrumb()}
          <div class="top-actions">
            <button class="search-button search-hint" type="button" ?disabled=${!live} aria-keyshortcuts=${this.shortcuts ? 'Control+K Meta+K /' : nothing} @click=${() => this.palette.open()}>
              ${icon('search')}<span class="search-label">${this.formatMessage(consoleMessages.searchShort)}</span>${shortcut ? html`<kbd>${shortcut}</kbd>` : nothing}
            </button>
            <slot name="tools"></slot>
          </div>
        </header>
        <main id="main" class="main" tabindex="-1" ?inert=${this._drawer} aria-label=${this.selectionLabel()}>
          ${renderState(this.mainView(live))}
          <div class="stage" ?hidden=${this.selection.kind !== 'view' || this._status === 'failed' || !live}></div>
        </main>
      </div>
      ${this.palette.render()}
      ${this.savedViews.renderDialog()}
      <div class="vh" role="status" aria-live="polite">${this._announce}</div>`
  }
}
