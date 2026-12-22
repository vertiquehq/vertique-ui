import { LitElement, html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit'
import { classMap } from 'lit/directives/class-map.js'
import { repeat } from 'lit/directives/repeat.js'
import type { UiContext, ViewDescriptor } from '@vertique/ui-core'
import { withUiContext, icon, sharedStyles, confirmAction } from '@vertique/ui-components'
import { consoleStyles } from './console-styles.js'
import { isEditableTarget, isSearchShortcut, shortcutLabel } from './keyboard.js'
import { MountController, type MountStatus } from './mount-controller.js'
import { figureText, describeFigure, freshness, visibleCards } from './overview.js'
import {
  intentTarget, normalizeBasePath, paramsEqual, paramsToSearch, parseLocation, safeHref, sanitizeParams,
  searchToParams, validateIntents, viewPath, type Params
} from './routing.js'
import {
  createSavedView, createSessionSavedViewStore, sanitizeSavedViews, visibleSavedViews
} from './saved-views.js'
import { buildEntries, moveIndex, permittedCommands, rankEntries, type SearchEntry } from './search.js'
import type {
  ConsoleCommand, ConsoleElementEventMap, ConsoleIntent, ConsoleOverviewCard, ConsoleRoute, ConsoleSavedView, ConsoleSavedViewStore
} from './types.js'
import {
  OVERVIEW_ID, groupViews, initials, normalizeViews, permittedViews, resolveSelection, type Selection
} from './views.js'

const WIDE_PX = 768
const NO_PARAMS: Params = Object.freeze({})

/** Brand mark: three facets of a V. Filled from the primary token in the console stylesheet. */
const mark = svg`<svg class="mark" viewBox="0 0 96 126" aria-hidden="true" focusable="false">
  <polygon class="left" points="6,42 30,32 30,110.57 6,90"/>
  <polygon class="middle" points="36,18 60,18 60,115.71 48,126 36,115.71"/>
  <polygon class="right" points="66,0 90,0 90,90 66,110.57"/>
</svg>`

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
    _searchOpen: { state: true },
    _query: { state: true },
    _active: { state: true },
    _saved: { state: true },
    _savedState: { state: true },
    _announce: { state: true },
    _saveError: { state: true },
    _epoch: { state: true },
    _sessionEnded: { state: true },
    _workspaceSlotted: { state: true }
  }

  declare views: readonly ViewDescriptor[]
  declare activeView: string | undefined
  declare basePath: string | undefined
  declare userName: string | undefined
  declare workspace: string | undefined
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
  private declare _searchOpen: boolean
  private declare _query: string
  private declare _active: number
  private declare _saved: readonly ConsoleSavedView[]
  private declare _savedState: 'loading' | 'ready' | 'unavailable'
  private declare _announce: string
  private declare _saveError: string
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
  private invoker: Element | null = null
  private announceFlip = false
  private lastSelectionKey = ''
  private sessionStore: ConsoleSavedViewStore | undefined
  private savedAbort: AbortController | undefined
  private contextSignal: AbortSignal | undefined
  private resizeObserver: ResizeObserver | undefined
  private intentListeners = new Map<string, (event: Event) => void>()
  private readonly mounts: MountController

  constructor() {
    super()
    this.views = []
    this.shortcuts = true
    this._invalidRoute = false
    this._params = NO_PARAMS
    this._status = 'idle'
    this._collapsed = false
    this._drawer = false
    this._searchOpen = false
    this._query = ''
    this._active = 0
    this._saved = []
    this._savedState = 'ready'
    this._announce = ''
    this._saveError = ''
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
    this.loadSaved()
  }

  override disconnectedCallback(): void {
    document.removeEventListener('keydown', this.onDocumentKeydown)
    window.removeEventListener('popstate', this.onPopState)
    this.resizeObserver?.disconnect()
    this.resizeObserver = undefined
    this.releaseContextSignal()
    this.savedAbort?.abort()
    this.savedAbort = undefined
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
    if (changed.has('params') && this.params !== undefined) this._params = sanitizeParams(this.params)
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
    if (changed.has('context')) this.sessionStore = undefined
    if (changed.has('savedViewStore') || changed.has('context')) this.loadSaved()
  }

  private liveContext(): UiContext | undefined {
    return this.context && !this._sessionEnded && !this.context.signal.aborted ? this.context : undefined
  }

  private selectionId(): string | undefined {
    return this.selection.kind === 'overview' ? OVERVIEW_ID : this.selection.kind === 'view' ? this.selection.view.id : undefined
  }

  private selectionLabel(): string {
    if (this.selection.kind === 'overview') return this.t('console.overview', 'Overview')
    if (this.selection.kind === 'view') return this.selection.view.label
    return this.t('console.unavailable.title', "This destination isn't available")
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
      this.say(this.t('console.revoked', 'A destination is no longer available to you.'))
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
        this.say(this.t('console.opened', 'Opened {name}', { name: this.selectionLabel() }))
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
    this._params = searchToParams(window.location.search)
  }

  private syncHistory(): void {
    if (this.base === undefined || !this.liveContext() || this._invalidRoute) return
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
  private navigate(view: string, params: Params = NO_PARAMS, options: { replace?: boolean; focus?: boolean } = {}): void {
    if (!this.permittedIds.has(view)) return
    const clean = sanitizeParams(params)
    const changedView = this.selectionId() !== view
    if (!changedView && paramsEqual(clean, this._params)) { this.closeDrawer(false); return }
    this._requested = view
    this._invalidRoute = false
    this._params = clean
    if (this.base !== undefined && this.activeView === undefined) {
      const url = `${viewPath(this.base, view)}${paramsToSearch(clean)}`
      if (options.replace) window.history.replaceState(null, '', url)
      else window.history.pushState(null, '', url)
    }
    if (changedView) {
      this.fire('vertique-view-selected', { id: view, params: clean })
      const label = view === OVERVIEW_ID ? this.t('console.overview', 'Overview') : this.permitted.find((v) => v.id === view)?.label ?? ''
      this.say(this.t('console.opened', 'Opened {name}', { name: label }))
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
          const target = intentTarget(intent, detail, this.permittedIds)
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
    this.navigate(view, sanitizeParams(detail.params), { replace: detail.replace === true })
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

  // ---- saved views -----------------------------------------------------

  private effectiveStore(): ConsoleSavedViewStore {
    if (this.savedViewStore) return this.savedViewStore
    this.sessionStore ??= createSessionSavedViewStore()
    return this.sessionStore
  }

  private loadSaved(): void {
    this.savedAbort?.abort()
    this._saved = []
    if (!this.isConnected || !this.liveContext()) return
    const store = this.effectiveStore()
    const abort = new AbortController()
    this.savedAbort = abort
    this._savedState = 'loading'
    Promise.resolve()
      .then(() => store.load(abort.signal))
      .then(
        (loaded) => {
          if (abort.signal.aborted) return
          this._saved = sanitizeSavedViews(loaded)
          this._savedState = 'ready'
        },
        () => {
          if (abort.signal.aborted) return
          this._saved = []
          this._savedState = 'unavailable'
        }
      )
  }

  private async submitSave(form: HTMLFormElement): Promise<void> {
    const input = form.elements.namedItem('name') as HTMLInputElement
    const id = this.selectionId()
    if (id === undefined) return
    const result = createSavedView(input.value, id, this._params, this._saved)
    if (!result.ok) {
      this._saveError = this.saveErrorText(result.reason)
      input.focus()
      return
    }
    const abort = this.savedAbort ?? new AbortController()
    try {
      await this.effectiveStore().save(result.view, abort.signal)
    } catch {
      this._saveError = this.t('console.save.failed', "Couldn't save this view. Try again.")
      input.focus()
      return
    }
    this._saved = [...this._saved, result.view]
    this._saveError = ''
    this.closeSaveDialog()
    this.say(this.t('console.save.done', 'Saved view {name}', { name: result.view.label }))
  }

  private saveErrorText(reason: string): string {
    switch (reason) {
      case 'empty': return this.t('console.save.empty', 'Enter a name.')
      case 'tooLong': return this.t('console.save.tooLong', 'Use 60 characters or fewer.')
      case 'duplicate': return this.t('console.save.duplicate', 'A saved view with this name already exists.')
      case 'full': return this.t('console.save.full', 'Remove a saved view before adding another.')
      default: return this.t('console.save.failed', "Couldn't save this view. Try again.")
    }
  }

  private async removeSaved(saved: ConsoleSavedView): Promise<void> {
    const confirmed = await confirmAction(this, {
      title: this.t('console.remove.title', 'Remove saved view?'),
      description: this.t('console.remove.description', 'Removes "{name}" from your saved views. The destination itself is not affected.', { name: saved.label }),
      confirm: this.t('console.remove.confirm', 'Remove'),
      cancel: this.t('console.cancel', 'Cancel'),
      danger: true
    })
    if (!confirmed) return
    try {
      await this.effectiveStore().remove(saved.id, (this.savedAbort ?? new AbortController()).signal)
      this._saved = this._saved.filter((item) => item.id !== saved.id)
      this.say(this.t('console.remove.done', 'Removed saved view'))
    } catch {
      this.say(this.t('console.remove.failed', "Couldn't remove the saved view."))
    }
  }

  private openSaveDialog(): void {
    this._saveError = ''
    this.invoker ??= this.deepActive()
    void this.updateComplete.then(() => {
      const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.save-dialog')
      const input = this.renderRoot.querySelector<HTMLInputElement>('dialog.save-dialog input')
      if (input) input.value = ''
      if (dialog && !dialog.open) dialog.showModal()
      input?.focus()
    })
  }

  private closeSaveDialog(): void {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.save-dialog')
    if (dialog?.open) dialog.close()
    this.restoreInvoker()
  }

  // ---- search palette --------------------------------------------------

  private deepActive(): Element | null {
    let active: Element | null = document.activeElement
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    return active
  }

  private restoreInvoker(): void {
    const target = this.invoker
    this.invoker = null
    if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true })
  }

  private readonly onDocumentKeydown = (event: KeyboardEvent): void => {
    if (!this.shortcuts || !this.isConnected) return
    const path = event.composedPath()
    const first = path[0]
    const idle = first === document.body || first === document.documentElement || first === document
    if (!path.includes(this) && !idle) return
    if (!isSearchShortcut(event, isEditableTarget(first))) return
    event.preventDefault()
    if (this._searchOpen) this.closeSearch(true)
    else if (this.liveContext()) this.openSearch()
  }

  private openSearch(): void {
    if (!this.liveContext()) return
    this.invoker = this.deepActive()
    this._query = ''
    this._active = 0
    this._searchOpen = true
    void this.updateComplete.then(() => {
      const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.palette')
      if (dialog && !dialog.open) dialog.showModal()
      this.renderRoot.querySelector<HTMLInputElement>('dialog.palette input')?.focus()
    })
  }

  private closeSearch(restore: boolean): void {
    const dialog = this.renderRoot.querySelector<HTMLDialogElement>('dialog.palette')
    if (dialog?.open) dialog.close()
    this._searchOpen = false
    if (restore) this.restoreInvoker()
  }

  private entries(): SearchEntry[] {
    const openable = this.permittedIds
    const destinations = this.permitted
    const saved = visibleSavedViews(this._saved, openable)
    const commands = permittedCommands(this.commands, openable, (action) => this.can(action))
    return rankEntries(
      buildEntries({
        t: (key, english, args) => this.t(key, english, args),
        destinations,
        saved,
        commands,
        canSaveCurrent: this.selectionId() !== undefined
      }),
      this._query
    )
  }

  private async runEntry(entry: SearchEntry): Promise<void> {
    this.closeSearch(false)
    const action = entry.action
    if (action.type === 'navigate') {
      this.invoker = null
      this.navigate(action.view, action.params, { focus: true })
      this.focusMain = true
    } else if (action.type === 'save-view') {
      this.openSaveDialog()
    } else {
      this.restoreInvoker()
      try {
        await action.run()
      } catch {
        this.say(this.t('console.command.failed', "That command couldn't be completed."))
      }
    }
  }

  private onPaletteKey(event: KeyboardEvent, entries: readonly SearchEntry[]): void {
    if (event.isComposing) return
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); this._active = moveIndex(this._active, 1, entries.length); break
      case 'ArrowUp': event.preventDefault(); this._active = moveIndex(this._active, -1, entries.length); break
      case 'Home': if (entries.length > 0) { event.preventDefault(); this._active = 0 } break
      case 'End': if (entries.length > 0) { event.preventDefault(); this._active = entries.length - 1 } break
      case 'Enter': {
        const entry = entries[this._active]
        if (entry) { event.preventDefault(); void this.runEntry(entry) }
        break
      }
      default: break
    }
  }

  // ---- drawer / collapse ----------------------------------------------

  private openDrawer(): void {
    this.invoker = this.deepActive()
    this._drawer = true
    void this.updateComplete.then(() => {
      this.renderRoot.querySelector<HTMLElement>('.rail .nav-item')?.focus()
    })
  }

  private closeDrawer(restore: boolean): void {
    if (!this._drawer) return
    this._drawer = false
    if (restore) this.restoreInvoker()
    else this.invoker = null
  }

  /** Keeps Tab inside the open drawer, including slotted host controls. */
  private onRailKeydown(event: KeyboardEvent): void {
    if (!this._drawer) return
    if (event.key === 'Escape') { event.preventDefault(); this.closeDrawer(true); return }
    if (event.key !== 'Tab') return
    const rail = this.renderRoot.querySelector<HTMLElement>('.rail')
    if (!rail) return
    const selector = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
    const found: HTMLElement[] = [...rail.querySelectorAll<HTMLElement>(selector)]
    for (const slot of rail.querySelectorAll<HTMLSlotElement>('slot')) {
      for (const node of slot.assignedElements({ flatten: true })) {
        if (node.matches(selector)) found.push(node as HTMLElement)
        found.push(...node.querySelectorAll<HTMLElement>(selector))
      }
    }
    const first = found[0]
    const last = found[found.length - 1]
    if (!first || !last) return
    const active = this.deepActive()
    if (event.shiftKey && (active === first || !rail.contains(active) && !found.includes(active as HTMLElement))) { event.preventDefault(); last.focus() }
    else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
  }

  // ---- rendering -------------------------------------------------------

  private formatNumber(n: number): string {
    return this.context?.locale.number(n) ?? String(n)
  }

  private renderNavItem(id: string, label: string, iconName: string | undefined, params: Params = NO_PARAMS, saved = false): TemplateResult {
    const here = this.selectionId() === id
    const current = saved ? here && Object.keys(params).length > 0 && paramsEqual(params, this._params) : here
    const href = this.hrefFor(id, params)
    const body = html`${iconName ? icon(iconName) : nothing}<span class="nav-label">${label}</span>`
    const ariaCurrent = current ? 'page' : nothing
    return href
      ? html`<li><a class="nav-item" href=${href} title=${label} aria-current=${ariaCurrent} @click=${(event: MouseEvent) => this.onNavClick(event, id, params)}>${body}</a></li>`
      : html`<li><button class="nav-item" type="button" title=${label} aria-current=${ariaCurrent} @click=${() => this.navigate(id, params)}>${body}</button></li>`
  }

  private onNavClick(event: MouseEvent, id: string, params: Params): void {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    this.navigate(id, params)
  }

  private renderNav(): TemplateResult {
    const saved = visibleSavedViews(this._saved, this.permittedIds)
    return html`<nav class="rail-nav" aria-label=${this.t('console.nav', 'Console navigation')}>
      <ul>${this.renderNavItem(OVERVIEW_ID, this.t('console.overview', 'Overview'), 'layers')}</ul>
      ${groupViews(this.permitted).map((group) => html`
        ${group.group ? html`<h3>${group.group}</h3>` : nothing}
        <ul>${group.views.map((view) => this.renderNavItem(view.id, view.label, view.icon))}</ul>`)}
      ${saved.length > 0 ? html`<h3>${this.t('console.saved', 'Saved views')}</h3>
        <ul>${saved.map((item) => this.renderNavItem(item.view, item.label, 'funnel', sanitizeParams(item.params), true))}</ul>` : nothing}
    </nav>`
  }

  private renderBrand(): TemplateResult {
    return html`<div class="brand">
      <slot name="brand-icon">${mark}</slot>
      <span class="wordmark"><slot name="brand">Vertique<small>${this.t('console.product', 'Console')}</small></slot></span>
      <button class="icon-btn rail-close" type="button" aria-label=${this.t('console.nav.close', 'Close navigation')} @click=${() => this.closeDrawer(true)}>${icon('x')}</button>
    </div>`
  }

  private renderUser(): TemplateResult {
    const letters = initials(this.userName)
    return html`<div class="user">
      <slot name="user">
        <span class="avatar" aria-hidden="true">${letters || icon('user')}</span>
        ${this.userName ? html`<span class="user-name">${this.userName}</span>` : nothing}
      </slot>
    </div>`
  }

  private renderBreadcrumb(): TemplateResult {
    const selection = this.selection
    const trail: string[] = []
    if (selection.kind === 'view' && selection.view.group) trail.push(selection.view.group)
    return html`<nav class="crumbs" aria-label=${this.t('console.breadcrumb', 'Breadcrumb')}>
      <ol>
        ${trail.map((item) => html`<li>${item}</li>`)}
        <li aria-current="page"><h1>${this.selectionLabel()}</h1></li>
      </ol>
    </nav>`
  }

  private renderOverview(): TemplateResult {
    const cards = visibleCards(this.overview, this.permittedIds, (action) => this.can(action))
    const saved = visibleSavedViews(this._saved, this.permittedIds)
    const shortcut = this.shortcuts ? shortcutLabel(typeof navigator === 'undefined' ? undefined : navigator.platform) : ''
    return html`<section class="overview" aria-labelledby="overview-title">
      <div class="overview-head">
        <div>
          <p class="eyebrow">${this.workspace || this.t('console.product', 'Console')}</p>
          <h2 id="overview-title">${this.t('console.overview', 'Overview')}</h2>
        </div>
        <div class="row-actions">
          <button class="search-button" type="button" @click=${() => this.openSearch()}>${icon('search')}<span>${this.t('console.search.open', 'Search destinations and commands')}</span>${shortcut ? html`<kbd>${shortcut}</kbd>` : nothing}</button>
        </div>
      </div>
      <section class="section" aria-labelledby="ov-figures">
        <h3 id="ov-figures">${this.t('console.overview.figures', 'Queues and activity')}</h3>
        ${cards.length === 0
          ? html`<p class="small-note">${this.t('console.overview.noFigures', 'No summary figures were provided. Open a destination from the navigation, or search to jump to one.')}</p>`
          : html`<ul class="tiles">${repeat(cards, (card) => card.id, (card) => this.renderCard(card))}</ul>`}
      </section>
      <section class="section" aria-labelledby="ov-destinations">
        <h3 id="ov-destinations">${this.t('console.overview.destinations', 'Destinations')}</h3>
        ${this.permitted.length === 0
          ? html`<p class="small-note">${this.t('console.overview.noDestinations', 'No destinations are available for this session.')}</p>`
          : html`<div class="dest-groups">${groupViews(this.permitted).map((group) => html`<div class="dest-group">
              ${group.group ? html`<h4>${group.group}</h4>` : nothing}
              <ul>${group.views.map((view) => html`<li>
                <button class="dest" type="button" @click=${() => this.navigate(view.id)}>${icon(view.icon ?? '')}<span class="dest-label">${view.label}</span>${icon('arrow-right')}</button>
              </li>`)}</ul>
            </div>`)}</div>`}
      </section>
      <section class="section" aria-labelledby="ov-saved">
        <h3 id="ov-saved">${this.t('console.saved', 'Saved views')}</h3>
        ${this._savedState === 'unavailable'
          ? html`<p class="small-note" role="status">${this.t('console.saved.unavailable', 'Saved views are unavailable right now.')}</p>`
          : saved.length === 0
            ? html`<p class="small-note">${this.t('console.saved.none', 'None yet. Open a destination, then use Save current view in search. A saved view remembers the destination and its filters only.')}</p>`
            : html`<ul class="chips">${saved.map((item) => html`<li class="chip">
                <button class="chip-link" type="button" @click=${() => this.navigate(item.view, sanitizeParams(item.params))}>${icon('funnel')}<span>${item.label}</span></button>
                <button class="chip-remove" type="button" aria-label=${this.t('console.remove.aria', 'Remove saved view {name}', { name: item.label })} @click=${() => void this.removeSaved(item)}>${icon('x')}<span class="vh">${this.t('console.remove.confirm', 'Remove')}</span></button>
              </li>`)}</ul>`}
      </section>
    </section>`
  }

  private renderCard(card: ConsoleOverviewCard): TemplateResult {
    const kind = describeFigure(card)
    const figure = figureText(kind, (key, english, args) => this.t(key, english, args), (n) => this.formatNumber(n))
    const stamp = freshness(card.asOf)
    const target = card.view
    const symbol = this.permitted.find((view) => view.id === target)?.icon ?? 'activity'
    const label = target
      ? html`<button class="tile-link" type="button" @click=${() => this.navigate(target, sanitizeParams(card.params))}>${card.label}</button>`
      : html`<strong class="tile-title">${card.label}</strong>`
    return html`<li class=${classMap({ tile: true, linked: target !== undefined, [`fig-${kind.kind}`]: true })}>
      <div class="tile-top">
        <span class="tile-icon">${icon(symbol)}</span>
        ${label}
        ${card.refreshable && card.status !== 'loading'
          ? html`<button class="tile-refresh" type="button" aria-label=${this.t('console.refresh.aria', 'Refresh {name}', { name: card.label })} @click=${() => this.fire('vertique-overview-refresh', { id: card.id })}>${icon('refresh-cw')}<span class="vh">${this.t('console.refresh', 'Refresh')}</span></button>`
          : nothing}
      </div>
      <div class="figure"><strong>${figure.value}</strong><span>${figure.basis}</span></div>
      ${card.note ? html`<p class="note">${card.note}</p>` : nothing}
      <div class="tile-foot">
        <span class="fresh">${icon('clock')}${stamp === undefined ? this.t('console.fresh.unknown', 'Update time unknown') : this.t('console.fresh.at', 'Updated {time}', { time: this.date(stamp) })}</span>
        ${target ? html`<span class="tile-go">${icon('arrow-right')}</span>` : nothing}
      </div>
    </li>`
  }

  private renderState(): TemplateResult | typeof nothing {
    if (!this.liveContext()) {
      return html`<div class="state" role="status">
        <p class="eyebrow"><span class="pulse"></span>${this.t('console.waiting.eyebrow', 'Waiting')}</p>
        <h2>${this._sessionEnded ? this.t('console.ended.title', 'This session has ended') : this.t('console.waiting.title', 'Waiting for a session')}</h2>
        <p>${this._sessionEnded
          ? this.t('console.ended.body', 'Sign in again to continue. Nothing from the previous session is shown.')
          : this.t('console.waiting.body', 'Destinations appear once the host provides a session.')}</p>
      </div>`
    }
    const selection = this.selection
    if (selection.kind === 'overview') return this.renderOverview()
    if (selection.kind === 'unavailable') {
      const fallback = this.permitted[0]
      return html`<div class="state">
        <p class="eyebrow">${this.t('console.unavailable.eyebrow', 'Not available')}</p>
        <h2>${this.t('console.unavailable.title', "This destination isn't available")}</h2>
        <p>${this.t('console.unavailable.body', "It may not be installed, or your access may not include it. Nothing was loaded.")}</p>
        <div class="row-actions">
          <button class="primary" type="button" @click=${() => this.navigate(fallback?.id ?? OVERVIEW_ID)}>${fallback ? this.t('console.go', 'Go to {name}', { name: fallback.label }) : this.t('console.go', 'Go to {name}', { name: this.t('console.overview', 'Overview') })}</button>
        </div>
      </div>`
    }
    if (this._status === 'failed') {
      return html`<div class="state" role="alert">
        <p class="eyebrow">${this.t('console.failed.eyebrow', 'Something went wrong')}</p>
        <h2>${this.t('console.failed.title', "This view couldn't be loaded")}</h2>
        <p>${this.t('console.failed.body', 'Try again. If it keeps happening, contact your administrator.')}</p>
        <div class="row-actions"><button class="primary" type="button" @click=${() => { this._epoch += 1 }}>${this.t('console.retry', 'Try again')}</button></div>
      </div>`
    }
    if (this._status === 'loading') {
      return html`<div class="state" role="status" aria-busy="true">
        <p class="eyebrow"><span class="pulse"></span>${this.t('console.loading.eyebrow', 'Loading')}</p>
        <h2>${this.t('console.loading.title', 'Loading {name}', { name: selection.view.label })}</h2>
      </div>`
    }
    return nothing
  }

  private renderPalette(): TemplateResult | typeof nothing {
    if (!this._searchOpen) return nothing
    const entries = this.entries()
    const activeId = entries[this._active] ? `opt-${this._active}` : undefined
    const kinds: Record<SearchEntry['kind'], string> = {
      destination: this.t('console.kind.destination', 'Destination'),
      saved: this.t('console.kind.saved', 'Saved view'),
      command: this.t('console.kind.command', 'Command'),
      action: this.t('console.kind.action', 'Action')
    }
    return html`<dialog class="palette" aria-labelledby="palette-title" @cancel=${() => { this._searchOpen = false; this.restoreInvoker() }} @click=${(event: MouseEvent) => { if (event.target === event.currentTarget) this.closeSearch(true) }}>
      <h2 id="palette-title" class="vh">${this.t('console.search.title', 'Search')}</h2>
      <div class="palette-field">
        ${icon('search')}
        <input type="text" role="combobox" autocomplete="off" spellcheck="false" aria-expanded=${entries.length > 0 ? 'true' : 'false'} aria-controls=${entries.length > 0 ? 'palette-list' : nothing} aria-autocomplete="list"
          aria-activedescendant=${activeId ?? nothing} aria-label=${this.t('console.search.label', 'Search destinations and commands')}
          placeholder=${this.t('console.search.placeholder', 'Type to search')} .value=${this._query}
          @input=${(event: InputEvent) => { this._query = (event.target as HTMLInputElement).value; this._active = 0 }}
          @keydown=${(event: KeyboardEvent) => this.onPaletteKey(event, entries)} />
        <kbd>Esc</kbd>
      </div>
      ${entries.length === 0
        ? html`<p class="no-results">${this.t('console.search.none', 'Nothing matches.')}</p>`
        : html`<ul class="results" id="palette-list" role="listbox" aria-label=${this.t('console.search.results', 'Results')}>
            ${entries.map((entry, index) => html`<li id=${`opt-${index}`} role="option" aria-selected=${index === this._active ? 'true' : 'false'}
              @mouseenter=${() => { this._active = index }} @click=${() => void this.runEntry(entry)}>
              <span class="opt-main">${entry.label}${entry.description ? html`<span class="opt-desc">${entry.description}</span>` : nothing}</span>
              <span class="opt-kind">${kinds[entry.kind]}</span></li>`)}
          </ul>`}
      <p class="vh" role="status">${this.t('console.search.count', '{count} results', { count: entries.length })}</p>
      <div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> ${this.t('console.search.move', 'to move')}</span><span><kbd>Enter</kbd> ${this.t('console.search.open.hint', 'to open')}</span></div>
    </dialog>`
  }

  private renderSaveDialog(): TemplateResult {
    return html`<dialog class="save-dialog" aria-labelledby="save-title" @cancel=${() => this.restoreInvoker()}>
      <form @submit=${(event: SubmitEvent) => { event.preventDefault(); void this.submitSave(event.currentTarget as HTMLFormElement) }}>
        <h2 id="save-title">${this.t('console.save.title', 'Save this view')}</h2>
        <p>${this.t('console.save.body', 'Saves the destination and its filters. It never saves data, cursors or credentials.')}</p>
        <label for="save-name">${this.t('console.save.name', 'Name')}</label>
        <input id="save-name" name="name" type="text" maxlength="60" autocomplete="off" aria-invalid=${this._saveError ? 'true' : 'false'} aria-describedby=${this._saveError ? 'save-error' : nothing} />
        ${this._saveError ? html`<span id="save-error" class="field-error" role="alert">${this._saveError}</span>` : nothing}
        <div class="row-actions">
          <button class="primary" type="submit">${this.t('console.save.confirm', 'Save')}</button>
          <button class="quiet" type="button" @click=${() => this.closeSaveDialog()}>${this.t('console.cancel', 'Cancel')}</button>
        </div>
      </form>
    </dialog>`
  }

  protected override render(): TemplateResult {
    const shortcut = this.shortcuts ? shortcutLabel(typeof navigator === 'undefined' ? undefined : navigator.platform) : ''
    const live = this.liveContext() !== undefined
    return html`
      <div class=${classMap({ frame: true, collapsed: this._collapsed, 'drawer-open': this._drawer })}>
        <aside class="rail" id="rail" @keydown=${(event: KeyboardEvent) => this.onRailKeydown(event)}>
          ${this.renderBrand()}
          <div class="workspace-slot" ?hidden=${!this.workspace && !this._workspaceSlotted}><slot name="workspace" @slotchange=${(event: Event) => { this._workspaceSlotted = (event.target as HTMLSlotElement).assignedNodes().length > 0 }}>${this.workspace ? html`<span class="workspace-name">${this.workspace}</span>` : nothing}</slot></div>
          ${this.renderNav()}
          <div class="rail-foot">
            <button class="nav-item collapse-toggle" type="button" aria-expanded=${this._collapsed ? 'false' : 'true'} @click=${() => { this._collapsed = !this._collapsed }}>
              ${icon(this._collapsed ? 'chevron-right' : 'chevron-left')}<span class="toggle-label nav-label">${this._collapsed ? this.t('console.expand', 'Expand navigation') : this.t('console.collapse', 'Collapse navigation')}</span>
            </button>
            ${this.renderUser()}
          </div>
        </aside>
        <div class="scrim" @click=${() => this.closeDrawer(true)}></div>
        <header class="top" ?inert=${this._drawer}>
          <a class="skip" href="#main" ?inert=${this._drawer} @click=${(event: Event) => { event.preventDefault(); this.focusMainRegion() }}>${this.t('console.skip', 'Skip to content')}</a>
          <button class="icon-btn menu-button" type="button" aria-label=${this.t('console.nav.open', 'Open navigation')} aria-controls="rail" aria-expanded=${this._drawer ? 'true' : 'false'} @click=${() => this.openDrawer()}>${icon('menu')}</button>
          ${this.renderBreadcrumb()}
          <div class="top-actions">
            <button class="search-button search-hint" type="button" ?disabled=${!live} aria-keyshortcuts=${this.shortcuts ? 'Control+K Meta+K /' : nothing} @click=${() => this.openSearch()}>
              ${icon('search')}<span class="search-label">${this.t('console.search.short', 'Search')}</span>${shortcut ? html`<kbd>${shortcut}</kbd>` : nothing}
            </button>
            <slot name="tools"></slot>
          </div>
        </header>
        <main id="main" class="main" tabindex="-1" ?inert=${this._drawer} aria-label=${this.selectionLabel()}>
          ${this.renderState()}
          <div class="stage" ?hidden=${this.selection.kind !== 'view' || this._status === 'failed' || !live}></div>
        </main>
      </div>
      ${this.renderPalette()}
      ${this.renderSaveDialog()}
      <div class="vh" role="status" aria-live="polite">${this._announce}</div>`
  }
}
