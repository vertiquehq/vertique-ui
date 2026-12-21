// Per-mount locale context: language lookup, typed message formatting, formatters and reactive switching.
// No global state, no DOM access, no host document mutation.

import { formatMessage, MessageSyntaxError, MissingArgumentError } from './locale-message.js'
import type { MessageArgs } from './locale-message.js'
import {
  baseLanguage, browserLanguages, canonicalLanguages, directionOf, lookupCandidates, runtimeTimeZone,
  validTimeZone
} from './locale-resolve.js'

/** Flat message catalogue: full message key to ICU message text. */
export type LocaleMessages = Readonly<Record<string, string>>

/** Host overrides: language tag to message catalogue. An override wins over the package text of the same language. */
export type LocaleOverrides = Readonly<Record<string, LocaleMessages>>

/** Loads one namespace of one language. A missing catalogue is `undefined` or `null`. */
export type CatalogueLoader = (
  namespace: string, language: string, signal: AbortSignal
) => Promise<LocaleMessages | null | undefined> | LocaleMessages | null | undefined

export interface LocaleDiagnostic {
  namespace: string
  key: string
  locale: string
  reason: 'missing' | 'malformed' | 'load-failed'
}

export interface LocaleOptions {
  /** Ordered BCP 47 preferences. Invalid tags are ignored. */
  languages?: readonly string[]
  /** Language the embedding element inherited, used when no preference is given. */
  inheritedLanguage?: string
  /** Locale for number and date formats; defaults to the first language. */
  formatLocale?: string
  /** IANA zone. An invalid explicit zone is a configuration error. */
  timeZone?: string
  /** Explicit direction; derived from the language otherwise. */
  direction?: 'ltr' | 'rtl'
  overrides?: LocaleOverrides
  load?: CatalogueLoader
  /** Longest wait for one staged catalogue load. Default 10000. */
  loadTimeoutMs?: number
  /** Receives namespace, key and locale only, once per distinct problem. */
  onDiagnostic?: (diagnostic: LocaleDiagnostic) => void
}

export interface LocaleContext {
  readonly language: string
  readonly direction: 'ltr' | 'rtl'
  readonly timeZone: string
  t(key: string, english: string, args?: Record<string, string | number>): string
  date(value: string | number | Date): string
  number(value: number): string
  subscribe(listener: () => void): () => void
  update(settings: Partial<LocaleOptions>): Promise<void>
}

/** A locale context its creator can release. Hosts that share one context across mounts own its lifetime. */
export interface DisposableLocaleContext extends LocaleContext {
  dispose(): void
}

const DEFAULT_LOAD_TIMEOUT_MS = 10_000
const MAX_CATALOGUE_ENTRIES = 20_000
const MAX_MESSAGE = 4096
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const INSTANT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/

interface Resolved {
  languages: string[]
  candidates: string[]
  language: string
  formatLocale: string
  timeZone: string
  direction: 'ltr' | 'rtl'
  overrides: Map<string, Map<string, string>>
  loader: CatalogueLoader | undefined
  loadTimeoutMs: number
  onDiagnostic: ((diagnostic: LocaleDiagnostic) => void) | undefined
  // lazily created formatters, valid for this immutable snapshot
  numberFormat?: Intl.NumberFormat
  dateTimeFormat?: Intl.DateTimeFormat
  dateOnlyFormat?: Intl.DateTimeFormat
}

type CatalogueState =
  | { state: 'loading'; done: Promise<void> }
  | { state: 'ready'; messages: Map<string, string> }
  | { state: 'failed' }

const NAMESPACE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/

/** The namespace is the key's first dotted segment; anything but a plain token has none and loads nothing. */
function namespaceOf(key: string): string {
  const dot = key.indexOf('.')
  if (dot <= 0) {
    return ''
  }
  const namespace = key.slice(0, dot)
  return NAMESPACE.test(namespace) ? namespace : ''
}

function sanitizeMessages(raw: unknown, namespace: string | undefined): Map<string, string> {
  const result = new Map<string, string>()
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return result
  }
  for (const key of Object.keys(raw)) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value !== 'string' || value.length > MAX_MESSAGE) {
      continue
    }
    if (namespace !== undefined && !key.startsWith(`${namespace}.`)) {
      continue // a catalogue cannot speak for another namespace
    }
    result.set(key, value)
    if (result.size >= MAX_CATALOGUE_ENTRIES) {
      break
    }
  }
  return result
}

function sanitizeOverrides(raw: LocaleOverrides | undefined): Map<string, Map<string, string>> {
  const result = new Map<string, Map<string, string>>()
  if (typeof raw !== 'object' || raw === null) {
    return result
  }
  for (const tag of Object.keys(raw)) {
    const [language] = canonicalLanguages([tag])
    if (language !== undefined) {
      result.set(language, sanitizeMessages(raw[tag], undefined))
    }
  }
  return result
}

function resolveOptions(options: LocaleOptions): Resolved {
  let languages = canonicalLanguages(options.languages ?? [])
  if (languages.length === 0 && options.inheritedLanguage !== undefined) {
    languages = canonicalLanguages([options.inheritedLanguage])
  }
  if (languages.length === 0) {
    languages = canonicalLanguages(browserLanguages())
  }
  if (languages.length === 0) {
    languages = ['en']
  }
  let formatLocale = languages[0]!
  if (options.formatLocale !== undefined) {
    const [explicit] = canonicalLanguages([options.formatLocale])
    if (explicit !== undefined) {
      formatLocale = explicit
    }
  }
  let timeZone: string
  if (options.timeZone !== undefined) {
    if (!validTimeZone(options.timeZone)) {
      throw new RangeError(
        `Unknown time zone "${String(options.timeZone).slice(0, 64)}": use an IANA zone such as "Europe/Helsinki" or "UTC"`
      )
    }
    timeZone = options.timeZone
  } else {
    timeZone = runtimeTimeZone()
  }
  const timeout = options.loadTimeoutMs
  return {
    languages,
    candidates: lookupCandidates(languages),
    language: languages[0]!,
    formatLocale,
    timeZone,
    direction: options.direction === 'rtl' || options.direction === 'ltr'
      ? options.direction
      : directionOf(languages[0]!),
    overrides: sanitizeOverrides(options.overrides),
    loader: typeof options.load === 'function' ? options.load : undefined,
    loadTimeoutMs: typeof timeout === 'number' && timeout > 0 && Number.isFinite(timeout)
      ? timeout
      : DEFAULT_LOAD_TIMEOUT_MS,
    onDiagnostic: typeof options.onDiagnostic === 'function' ? options.onDiagnostic : undefined
  }
}

/** Candidates that are tried before the bundled English source takes over. */
function activeCandidates(candidates: readonly string[]): string[] {
  const result: string[] = []
  for (const candidate of candidates) {
    result.push(candidate)
    if (candidate === 'en') {
      break
    }
  }
  return result
}

export function createLocaleContext(options: LocaleOptions = {}): DisposableLocaleContext {
  let current = resolveOptions(options ?? {})
  let requested: LocaleOptions = { ...options }
  let disposed = false
  let sequence = 0
  const lifetime = new AbortController()
  const listeners = new Set<() => void>()
  const catalogues = new Map<string, CatalogueState>() // `${namespace}\u0000${language}`
  const activeNamespaces = new Set<string>()
  const reported = new Set<string>()
  let notifyScheduled = false

  function report(snapshot: Resolved, diagnostic: LocaleDiagnostic): void {
    if (snapshot.onDiagnostic === undefined) {
      return
    }
    const id = `${diagnostic.namespace}\u0000${diagnostic.key}\u0000${diagnostic.locale}\u0000${diagnostic.reason}`
    if (reported.has(id) || reported.size >= 1000) {
      return
    }
    reported.add(id)
    try {
      snapshot.onDiagnostic(diagnostic)
    } catch {
      // diagnostics must never break rendering
    }
  }

  function notify(): void {
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) {
        continue
      }
      try {
        listener()
      } catch (error) {
        const sink = (globalThis as { reportError?: (e: unknown) => void }).reportError
        if (typeof sink === 'function') {
          sink(error)
        } else {
          console.error(error)
        }
      }
    }
  }

  function scheduleNotify(): void {
    if (notifyScheduled || disposed) {
      return
    }
    notifyScheduled = true
    queueMicrotask(() => {
      notifyScheduled = false
      if (!disposed) {
        notify()
      }
    })
  }

  /** Starts (once) the load of one namespace and language, bounded by the timeout and the given signal. */
  function ensureCatalogue(
    snapshot: Resolved, namespace: string, language: string, parent: AbortSignal, announce: boolean
  ): CatalogueState | undefined {
    const loader = snapshot.loader
    if (loader === undefined || namespace === '') {
      return undefined
    }
    const id = `${namespace}\u0000${language}`
    const existing = catalogues.get(id)
    if (existing !== undefined) {
      return existing
    }
    const own = new AbortController()
    const abort = (): void => own.abort()
    parent.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(abort, snapshot.loadTimeoutMs)
    const done = (async (): Promise<void> => {
      try {
        const loaded = await Promise.race([
          Promise.resolve().then(() => loader(namespace, language, own.signal)),
          new Promise<never>((_, reject) => {
            own.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
          })
        ])
        if (disposed) {
          return
        }
        if (loaded === undefined || loaded === null) {
          catalogues.set(id, { state: 'ready', messages: new Map() })
        } else {
          catalogues.set(id, { state: 'ready', messages: sanitizeMessages(loaded, namespace) })
          if (announce) {
            scheduleNotify()
          }
        }
      } catch {
        if (!disposed) {
          catalogues.set(id, { state: 'failed' })
          report(snapshot, { namespace, key: '', locale: language, reason: 'load-failed' })
        }
      } finally {
        clearTimeout(timer)
        parent.removeEventListener('abort', abort)
      }
    })()
    const state: CatalogueState = { state: 'loading', done }
    catalogues.set(id, state)
    return state
  }

  function numberFormat(snapshot: Resolved): Intl.NumberFormat {
    snapshot.numberFormat ??= new Intl.NumberFormat(snapshot.formatLocale)
    return snapshot.numberFormat
  }

  function formatNumber(snapshot: Resolved, value: number): string {
    return numberFormat(snapshot).format(value)
  }

  function lookup(snapshot: Resolved, candidate: string, key: string): string | undefined {
    const override = snapshot.overrides.get(candidate)?.get(key)
    if (override !== undefined) {
      return override
    }
    const entry = catalogues.get(`${namespaceOf(key)}\u0000${candidate}`)
    if (entry !== undefined && entry.state === 'ready') {
      return entry.messages.get(key)
    }
    return undefined
  }

  function translate(key: string, english: string, rawArgs?: Record<string, string | number>): string {
    const snapshot = current
    const namespace = namespaceOf(key)
    const args: Record<string, string | number> = {}
    if (rawArgs !== undefined && rawArgs !== null) {
      for (const name of Object.keys(rawArgs)) {
        const value = rawArgs[name]
        if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
          args[name] = value
        }
      }
    }
    const frozen: MessageArgs = args
    if (namespace !== '' && !disposed) {
      activeNamespaces.add(namespace)
    }
    for (const candidate of activeCandidates(snapshot.candidates)) {
      if (namespace !== '' && !disposed) {
        ensureCatalogue(snapshot, namespace, candidate, lifetime.signal, true)
      }
      const message = lookup(snapshot, candidate, key)
      if (message !== undefined) {
        try {
          return formatMessage(message, frozen, {
            language: candidate,
            number: (value) => formatNumber(snapshot, value),
            lenient: false
          })
        } catch (error) {
          if (error instanceof MessageSyntaxError || error instanceof MissingArgumentError) {
            report(snapshot, { namespace, key, locale: candidate, reason: 'malformed' })
          } else {
            throw error
          }
        }
      }
      if (candidate === snapshot.candidates[0] && baseLanguage(candidate) !== 'en') {
        const entry = catalogues.get(`${namespace}\u0000${candidate}`)
        if (snapshot.overrides.get(candidate) !== undefined || (entry !== undefined && entry.state === 'ready')) {
          report(snapshot, { namespace, key, locale: candidate, reason: 'missing' })
        }
      }
      if (candidate === 'en') {
        break
      }
    }
    // bundled English source
    try {
      return formatMessage(english, frozen, {
        language: 'en',
        number: (value) => formatNumber(snapshot, value),
        lenient: true
      })
    } catch {
      report(snapshot, { namespace, key, locale: 'en', reason: 'malformed' })
      return english
    }
  }

  function formatDate(value: string | number | Date): string {
    const snapshot = current
    let instant: Date | undefined
    let dateOnly = false
    if (typeof value === 'string') {
      const only = DATE_ONLY.exec(value)
      if (only !== null) {
        const [year, month, day] = [Number(only[1]), Number(only[2]), Number(only[3])]
        const probe = new Date(Date.UTC(year, month - 1, day))
        if (probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day) {
          instant = probe
          dateOnly = true
        }
      } else {
        const match = INSTANT.exec(value)
        if (match !== null) {
          const millis = (match[2] ?? '').slice(0, 3).padEnd(3, '0')
          const parsed = new Date(`${match[1]!.length === 16 ? `${match[1]}:00` : match[1]}.${millis}${match[3]}`)
          if (!Number.isNaN(parsed.getTime())) {
            instant = parsed
          }
        }
      }
      if (instant === undefined) {
        return value // not a date: show the original text unchanged
      }
    } else if (value instanceof Date) {
      instant = Number.isNaN(value.getTime()) ? undefined : value
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      const parsed = new Date(value)
      instant = Number.isNaN(parsed.getTime()) ? undefined : parsed
    }
    if (instant === undefined) {
      return ''
    }
    try {
      if (dateOnly) {
        snapshot.dateOnlyFormat ??= new Intl.DateTimeFormat(snapshot.formatLocale, {
          dateStyle: 'medium', timeZone: 'UTC'
        })
        return snapshot.dateOnlyFormat.format(instant)
      }
      snapshot.dateTimeFormat ??= new Intl.DateTimeFormat(snapshot.formatLocale, {
        dateStyle: 'medium', timeStyle: 'short', timeZone: snapshot.timeZone
      })
      return snapshot.dateTimeFormat.format(instant)
    } catch {
      return ''
    }
  }

  function formatPlainNumber(value: number): string {
    const snapshot = current
    if (typeof value === 'number' && !Number.isFinite(value)) {
      return ''
    }
    try {
      // exact for bigint and canonical decimal strings handed over by the application
      return numberFormat(snapshot).format(value as never)
    } catch {
      return ''
    }
  }

  async function update(settings: Partial<LocaleOptions>): Promise<void> {
    if (disposed) {
      return
    }
    const next: LocaleOptions = { ...requested, ...settings }
    const snapshot = resolveOptions(next) // throws (rejects) on an invalid explicit zone
    requested = next
    const token = ++sequence
    // retry catalogues that failed before this switch
    for (const [id, state] of [...catalogues]) {
      if (state.state === 'failed' || (settings.load !== undefined && state.state !== 'loading')) {
        catalogues.delete(id)
      }
    }
    const waits: Promise<void>[] = []
    for (const namespace of activeNamespaces) {
      for (const candidate of activeCandidates(snapshot.candidates)) {
        const state = ensureCatalogue(snapshot, namespace, candidate, lifetime.signal, false)
        if (state !== undefined && state.state === 'loading') {
          waits.push(state.done)
        }
      }
    }
    if (waits.length > 0) {
      await Promise.all(waits)
    }
    if (disposed || token !== sequence) {
      return // a later selection or disposal wins; this one never commits
    }
    current = snapshot
    notify()
  }

  const context: DisposableLocaleContext = {
    get language() { return current.language },
    get direction() { return current.direction },
    get timeZone() { return current.timeZone },
    t: translate,
    date: formatDate,
    number: formatPlainNumber,
    subscribe(listener: () => void): () => void {
      if (typeof listener !== 'function') {
        throw new TypeError('subscribe: expected a listener')
      }
      if (disposed) {
        return () => {}
      }
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    update,
    dispose(): void {
      if (disposed) {
        return
      }
      disposed = true
      listeners.clear()
      lifetime.abort()
    }
  }
  return context
}
