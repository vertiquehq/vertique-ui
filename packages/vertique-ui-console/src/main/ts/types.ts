import type { UiContext, ViewDescriptor } from '@vertique/ui-core'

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

export interface ConsoleElement extends HTMLElement {
  context?: UiContext
  views: readonly ViewDescriptor[]
  activeView?: string
  basePath?: string
  userName?: string
  workspace?: string
  params?: Readonly<Record<string, string>>
  overview?: readonly ConsoleOverviewCard[]
  commands?: readonly ConsoleCommand[]
  savedViewStore?: ConsoleSavedViewStore
  intents?: readonly ConsoleIntent[]
  linkFor?: (viewId: string) => string | undefined
  shortcuts?: boolean
}

declare global {
  interface HTMLElementTagNameMap {
    'vertique-console': ConsoleElement
  }
}
