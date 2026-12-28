import type { UiContext, ViewDescriptor } from '@vertique/ui-core'

/** Optional per-console bounds on navigation state. */
export interface ConsoleRouteLimits {
  /** Maximum number of parameters, from 0 to 16. Defaults to 16. */
  readonly maxParams?: number
  /** Maximum value length in UTF-16 code units, from 0 to 256. Defaults to 256. */
  readonly maxValueLength?: number
}

/** Route state the console keeps for the mounted view. Never contains data, cursors or credentials. */
export interface ConsoleRoute {
  readonly view: string
  readonly params: Readonly<Record<string, string>>
}

/** The element handed to `ViewDescriptor.mount`. */
export interface ConsoleViewContainer extends HTMLElement {
  readonly route: ConsoleRoute
}

/** A summary row supplied by the host. The console never fetches anything on its behalf. */
export interface ConsoleOverviewCard {
  readonly id: string
  readonly label: string
  /** Destination opened by the label. The card is hidden when this view is not permitted. */
  readonly view?: string
  readonly params?: Readonly<Record<string, string>>
  readonly requires?: readonly string[]
  readonly status?: 'ready' | 'loading' | 'unavailable'
  readonly count?: number
  /** `loaded`: rows currently held (default). `total`: a total the server reported. */
  readonly basis?: 'loaded' | 'total'
  /** True when another page exists. Only meaningful for `loaded`. */
  readonly more?: boolean
  readonly asOf?: string | number | Date
  readonly note?: string
  readonly refreshable?: boolean
}

export interface ConsoleCommand {
  readonly id: string
  readonly label: string
  readonly description?: string
  readonly group?: string
  readonly keywords?: readonly string[]
  readonly requires?: readonly string[]
  /** Navigate to this permitted view. Give `view` or `run`, not both. */
  readonly view?: string
  readonly params?: Readonly<Record<string, string>>
  /** Or run host code. A command with both `view` and `run` is rejected. */
  readonly run?: () => void | Promise<void>
}

export interface ConsoleSavedView {
  readonly id: string
  readonly label: string
  readonly view: string
  readonly params?: Readonly<Record<string, string>>
}

export interface ConsoleSavedViewStore {
  load(signal: AbortSignal): readonly ConsoleSavedView[] | Promise<readonly ConsoleSavedView[]>
  save(view: ConsoleSavedView, signal: AbortSignal): void | Promise<void>
  remove(id: string, signal: AbortSignal): void | Promise<void>
}

/** Maps a bubbling application event to a console destination. */
export interface ConsoleIntent {
  readonly event: string
  readonly view: string
  readonly param: string
  /** Key of the event detail holding the value. Defaults to `param`. */
  readonly detail?: string
}

/** Detail of `vertique-view-selected`: the view the person moved to, with the route parameters when it has them. */
export interface ConsoleViewSelectedDetail {
  readonly id: string
  readonly params?: Readonly<Record<string, string>>
}

/**
 * Detail of `vertique-params-changed`: the view whose parameters changed, the cleaned parameters, and whether the
 * host should replace the current history entry instead of adding one.
 */
export interface ConsoleParamsChangedDetail {
  readonly id: string
  readonly params: Readonly<Record<string, string>>
  readonly replace: boolean
}

/** Detail of `vertique-overview-refresh`: the overview card whose refresh button was pressed. */
export interface ConsoleOverviewRefreshDetail {
  readonly id: string
}

/**
 * Every event `<vertique-console>` fires. All bubble and cross shadow boundaries. The console never fetches
 * for the host: it reports intent and the host answers.
 */
export interface ConsoleElementEventMap {
  /**
   * Fires when the selected view changes through navigation or the browser's back and forward buttons. A
   * move from the browser history carries only the id.
   */
  'vertique-view-selected': CustomEvent<ConsoleViewSelectedDetail>
  /**
   * Fires when a view changes only its parameters and the host routes the view (`activeView` is set), whether or not
   * `basePath` is set. The host writes the parameters to its address. It does not fire when the view changes, when
   * the parameters are unchanged, or when the console routes itself.
   */
  'vertique-params-changed': CustomEvent<ConsoleParamsChangedDetail>
  /** Fires when the person asks to refresh an overview card that is `refreshable`. */
  'vertique-overview-refresh': CustomEvent<ConsoleOverviewRefreshDetail>
}

/** The element as a host sees it. */
export interface ConsoleElement extends HTMLElement {
  /** The host's context: session, locale and permissions. Without a live one the console shows nothing. */
  context?: UiContext
  /** The views the console can open. Each is shown only to a session that may use it. */
  views: readonly ViewDescriptor[]
  /** The view to show. When set, the console does not read or write the browser location. */
  activeView?: string
  /** The path the console owns in the browser location. Without one it leaves the browser location alone. */
  basePath?: string
  /** The signed-in person's name, shown in the user menu. */
  userName?: string
  /** The name of the current workspace. */
  workspace?: string
  /** Tighten navigation limits for this console. */
  routeLimits?: ConsoleRouteLimits
  /** Route parameters of the current view. */
  params?: Readonly<Record<string, string>>
  /** Summary cards for the overview, supplied by the host. */
  overview?: readonly ConsoleOverviewCard[]
  /** Commands offered by the command palette next to the views. */
  commands?: readonly ConsoleCommand[]
  /** Where saved views are loaded from and kept. */
  savedViewStore?: ConsoleSavedViewStore
  /** Maps application events from a mounted view to console destinations. */
  intents?: readonly ConsoleIntent[]
  /** Builds the link of a view when the console has no `basePath`. */
  linkFor?: (viewId: string) => string | undefined
  /** Keyboard shortcuts. Defaults to true. */
  shortcuts?: boolean
}

declare global {
  interface HTMLElementTagNameMap {
    'vertique-console': ConsoleElement
  }
  interface HTMLElementEventMap extends ConsoleElementEventMap {}
}
