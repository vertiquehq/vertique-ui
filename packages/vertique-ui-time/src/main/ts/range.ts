/// <reference lib="esnext.temporal" />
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

type Provider = typeof Temporal
type Failure = Extract<Resolution, { ok: false }>['error']
type Interval = { from?: bigint; before?: bigint }
const elapsed = new Map([['15m', 15], ['1h', 60], ['24h', 1440], ['7d', 10080]])
const reserved = new Set([...elapsed.keys(), 'today', 'yesterday', 'week', 'lastWeek',
  'month', 'lastMonth', 'year', 'custom', 'any', 'extra'])
const bindings = new WeakMap<LocaleContext, TimeService>()

class InvalidRange extends Error {
  constructor(readonly reason: Failure) { super(reason) }
}

function weekday(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 7
}

/** ISO weekday, Monday 1 through Sunday 7. Respect the committed formatting locale. */
export function weekStart(locale: LocaleContext, override?: number): number {
  if (override !== undefined) {
    if (!weekday(override)) throw new RangeError('Expected an ISO weekday')
    return override
  }
  try {
    const tag = new Intl.Locale(locale.formatLocale ?? locale.language) as Intl.Locale & {
      getWeekInfo?(): { firstDay: number }
      weekInfo?: { firstDay: number }
    }
    const first = tag.getWeekInfo?.()?.firstDay ?? tag.weekInfo?.firstDay
    if (first !== undefined && weekday(first)) return first
  } catch { /* Older engines can lack Intl.Locale or the host tag. */ }
  return 1
}

function validZone(zone: string): boolean {
  if (typeof zone !== 'string' || !zone || /^[+-]/.test(zone)) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch { return false }
}

// Split at whole seconds. A Date can represent every whole second in this range,
// including years 0001–0099, but cannot carry the remaining microseconds.
const wire = /^(\d{4}-\d\d-\d\d)T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)(?:\.(\d{1,6}))?(Z|[+-]\d\d:[0-5]\d)$/
const wall = /^(?!0000)\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/
const first = BigInt(Date.parse('0001-01-01T00:00:00Z')) * 1000n
const limit = BigInt(Date.parse('+010000-01-01T00:00:00Z')) * 1000n

function checked(value: bigint): bigint {
  if (value < first || value >= limit) throw new InvalidRange('overflow')
  return value
}

function parse(value: string): bigint {
  const match = typeof value === 'string' && wire.exec(value)
  if (!match) throw new InvalidRange('format')
  const [, day, hour, minute, second, fraction = '', offset] = match
  const whole = Date.parse(day + 'T' + hour + ':' + minute + ':' + second + 'Z')
  if (!Number.isFinite(whole) || new Date(whole).toISOString().slice(0, 10) !== day) throw new InvalidRange('format')
  const minutes = offset === 'Z' ? 0 : Number(offset.slice(1, 3)) * 60 + Number(offset.slice(4))
  if (minutes > 1080) throw new InvalidRange('format')
  const utc = whole - (offset[0] === '-' ? -minutes : minutes) * 60000
  return checked(BigInt(utc) * 1000n + BigInt(fraction.padEnd(6, '0')))
}

function canonical(value: bigint): string {
  const micros = (checked(value) % 1000000n + 1000000n) % 1000000n
  const seconds = new Date(Number((value - micros) / 1000n)).toISOString().slice(0, 19)
  return seconds + (micros ? '.' + String(micros).padStart(6, '0').replace(/0+$/, '') : '') + 'Z'
}

function bounds({ from, before }: Bounds): Interval {
  const start = from === undefined ? undefined : parse(from)
  const end = before === undefined ? undefined : parse(before)
  if (start !== undefined && end !== undefined && start >= end) throw new InvalidRange('order')
  return { from: start, before: end }
}

function civil(provider: Provider, now: bigint, input: RangeInput): Interval {
  const { timeZone, firstDayOfWeek, selection } = input
  const today = provider.Instant.from(canonical(now)).toZonedDateTimeISO(timeZone).toPlainDate()
  const boundary = (date: Temporal.PlainDate) => checked(date.toPlainDateTime()
    .toZonedDateTime(timeZone, { disambiguation: 'compatible' }).epochNanoseconds / 1000n)
  let start = today
  let end: Temporal.PlainDate | undefined
  switch (selection.preset) {
    case 'today': break
    case 'yesterday':
      end = today
      start = end.subtract({ days: 1 })
      break
    case 'week':
    case 'lastWeek':
      start = today.subtract({ days: (today.dayOfWeek - firstDayOfWeek + 7) % 7 })
      if (selection.preset === 'lastWeek') {
        end = start
        start = end.subtract({ days: 7 })
      }
      break
    case 'month':
    case 'lastMonth':
      start = today.with({ day: 1 })
      if (selection.preset === 'lastMonth') {
        end = start
        start = end.subtract({ months: 1 })
      }
      break
    case 'year': start = today.with({ month: 1, day: 1 }); break
    default: throw new InvalidRange('configuration')
  }
  return { from: boundary(start), before: end && boundary(end) }
}

function selected(provider: Provider | undefined, input: RangeInput): Interval {
  const { selection, timeZone, firstDayOfWeek } = input
  if (!selection.field?.trim() || !validZone(timeZone) || !weekday(firstDayOfWeek)) throw new InvalidRange('configuration')
  const now = parse(input.now)
  const extras = new Map<string, number>()
  for (const { key, minutes } of input.extras ?? []) {
    if (typeof key !== 'string' || !key.trim() || reserved.has(key) || extras.has(key) || !Number.isSafeInteger(minutes) || minutes < 1) {
      throw new InvalidRange('configuration')
    }
    extras.set(key, minutes)
  }
  if (selection.preset === 'any') return {}
  if (selection.preset === 'custom') {
    const result = bounds(selection.bounds)
    if (result.from === undefined && result.before === undefined) throw new InvalidRange('format')
    return result
  }
  const minutes = selection.preset === 'extra' ? extras.get(selection.key) : elapsed.get(selection.preset)
  if (minutes !== undefined) {
    if (BigInt(minutes) * 60000000n > now - first) throw new InvalidRange('overflow')
    const from = provider
      ? provider.Instant.from(canonical(now)).subtract({ minutes }).epochNanoseconds / 1000n
      : now - BigInt(minutes) * 60000000n
    return { from }
  }
  if (!provider) throw new InvalidRange('configuration')
  return civil(provider, now, input)
}

function resolve(provider: Provider | undefined, input: RangeInput): Resolution {
  try {
    let { from, before } = selected(provider, input)
    const fixed = bounds(input.fixedBounds ?? {})
    if (fixed.from !== undefined && (from === undefined || fixed.from > from)) from = fixed.from
    if (fixed.before !== undefined && (before === undefined || fixed.before < before)) before = fixed.before
    if (from !== undefined && before !== undefined && from >= before) throw new InvalidRange('empty')
    const range = Object.freeze({
      ...(from !== undefined && { from: canonical(from) }),
      ...(before !== undefined && { before: canonical(before) })
    })
    return Object.freeze({ ok: true, range, constrained: fixed.from !== undefined || fixed.before !== undefined })
  } catch (error) {
    return Object.freeze({ ok: false, error: error instanceof InvalidRange ? error.reason : 'configuration' })
  }
}

function bind(locale: LocaleContext, service: TimeService): LocaleContext {
  const facade: LocaleContext = {
    get language() { return locale.language },
    get formatLocale() { return locale.formatLocale },
    get direction() { return locale.direction },
    get timeZone() { return locale.timeZone },
    formatMessage: (...args) => locale.formatMessage(...args),
    formatRich: (message, values, tags) => locale.formatRich(message, values, tags),
    date: value => locale.date(value),
    number: value => locale.number(value),
    list: (...args) => locale.list(...args),
    relativeTime: (...args) => locale.relativeTime(...args),
    subscribe: listener => locale.subscribe(listener),
    update: settings => locale.update(settings)
  }
  bindings.set(facade, service)
  return facade
}

function service(provider?: Provider): TimeService {
  const time: TimeService = {
    civilAvailable: !!provider,
    resolveRange: input => resolve(provider, input),
    wallTime(value, zone) {
      if (!provider || !validZone(zone)) return undefined
      try {
        const local = provider.Instant.from(canonical(parse(value))).toZonedDateTimeISO(zone).toPlainDateTime()
        return local.year > 0 && local.year <= 9999 ? local.toString() : undefined
      } catch { return undefined }
    },
    toInstant(value, zone) {
      if (!provider || !validZone(zone) || typeof value !== 'string' || !wall.test(value)) return undefined
      try {
        const local = provider.PlainDateTime.from(value, { overflow: 'reject' })
        const zoned = local.toZonedDateTime(zone, { disambiguation: 'compatible' })
        return canonical(zoned.epochNanoseconds / 1000n)
      } catch { return undefined }
    },
    withLocale: locale => bind(locale, time)
  }
  return Object.freeze(time)
}

// Exercise the operations we use, including a named zone and a sub-millisecond instant.
function probe(value: unknown): Provider | undefined {
  try {
    const api = value as Provider
    const instant = api.Instant.from('1970-01-01T00:00:00.000001Z')
    const zoned = instant.toZonedDateTimeISO('America/New_York')
    const date = api.PlainDate.from('1970-01-01').subtract({ days: 1 })
    const local = api.PlainDateTime.from('1969-12-31T19:00:00.000001')
    if (zoned instanceof api.ZonedDateTime && instant.epochNanoseconds === 1000n &&
        instant.subtract({ minutes: 1 }).epochNanoseconds === -59999999000n &&
        zoned.toPlainDateTime().toString() === local.toString() &&
        zoned.toPlainDate().with({ day: 31 }).dayOfWeek === date.dayOfWeek &&
        date.toPlainDateTime().toZonedDateTime('UTC').epochNanoseconds === -86400000000000n &&
        local.toZonedDateTime('America/New_York', { disambiguation: 'compatible' }).epochNanoseconds === 1000n) {
      return api
    }
  } catch { /* Missing or incomplete provider. */ }
  return undefined
}

function nativeProvider(): Provider | undefined {
  try { return probe(Reflect.get(globalThis, 'Temporal')) }
  catch { return undefined }
}

/** Initialize once for a host. A loader must return the Temporal namespace itself. */
export async function createTimeService(options: TimeOptions = {}): Promise<TimeService> {
  const native = nativeProvider()
  if (native) return service(native)
  try {
    const provider = probe(await options.fallback?.())
    if (provider) return service(provider)
  } catch { /* Keep loader failures private to the host. */ }
  const error = new Error('Civil time is unavailable')
  error.name = 'TimeConfigurationError'
  throw error
}

/** Without a host binding, use native Temporal or support only exact instants. */
export function timeFor(locale: LocaleContext): TimeService {
  return bindings.get(locale) ?? service(nativeProvider())
}
