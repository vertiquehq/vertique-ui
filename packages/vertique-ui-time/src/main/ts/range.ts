import type { LocaleContext } from '@vertique/ui-core'

/** ISO calendar date, independent of the console time zone. */
export type Day = string
/** ISO timestamp with an offset, normalized to UTC when resolving a range. */
export type Instant = string

/** Inclusive start and exclusive end. Omitted sides are open. */
export interface Bounds {
  readonly from?: Instant
  readonly before?: Instant
}

export interface Field {
  readonly key: string
  readonly label: string
  readonly from: string
  readonly before: string
}

export interface Preset {
  readonly key: string
  readonly label: string
  readonly minutes: number
}

export type Standard = '15m' | '1h' | '24h' | '7d' | 'today' | 'yesterday'
  | 'week' | 'lastWeek' | 'month' | 'lastMonth' | 'year'

export type Selection =
  | { readonly field: string; readonly preset: Standard | 'any' }
  | { readonly field: string; readonly preset: 'custom'; readonly bounds: Bounds }
  | { readonly field: string; readonly preset: 'extra'; readonly key: string }

export interface RangeInput {
  readonly selection: Selection
  /** Sample once per listing, including when resolving several fields. */
  readonly now: Instant
  readonly timeZone: string
  /** ISO weekday, Monday 1 through Sunday 7. */
  readonly firstDayOfWeek: number
  readonly extras?: readonly Preset[]
  readonly fixedBounds?: Bounds
}

export type Resolution =
  | { readonly ok: true; readonly range: Bounds; readonly constrained: boolean }
  | { readonly ok: false; readonly error: 'configuration' | 'format' | 'order' | 'overflow' | 'empty' }

export interface TimeOptions {
  /** Load a compatible Temporal namespace only if the host lacks native support. */
  readonly fallback?: () => Promise<unknown>
}

export interface TimeService {
  readonly civilAvailable: boolean
  resolveRange(input: RangeInput): Resolution
  wallTime(value: Instant, zone: string): string | undefined
  toInstant(wall: string, zone: string): Instant | undefined
  withLocale(locale: LocaleContext): LocaleContext
}
