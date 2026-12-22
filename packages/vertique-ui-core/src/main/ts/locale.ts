// Per-mount locale context: language lookup, typed message formatting, formatters and reactive switching.
// No global state, no DOM access, no host document mutation.

import { createFormatters, createIntl, createIntlCache, IntlErrorCode } from '@formatjs/intl'
import type {
  LocaleMessage, MessageDescriptor, MessageTags, MessageValues, PrecompiledMessage, TagFunction
} from './message.js'
import {
  baseLanguage, browserLanguages, canonicalLanguages, directionOf, lookupCandidates, runtimeTimeZone,
  validTimeZone
} from './locale-resolve.js'

/**
 * Flat message catalogue: full message key to ICU MessageFormat text, or to the same message precompiled
 * (`formatjs compile --ast`). A host pack may mix both.
 */
export type LocaleMessages = Readonly<Record<string, LocaleMessage>>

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

/** Named formats a message can select, such as `{amount, number, price}`. Set once on the context. */
export interface LocaleFormats {
  readonly number?: Readonly<Record<string, Intl.NumberFormatOptions>>
  readonly date?: Readonly<Record<string, Intl.DateTimeFormatOptions>>
  readonly time?: Readonly<Record<string, Intl.DateTimeFormatOptions>>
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
  /** Named number, date and time formats for messages. They apply in the context's format locale and zone. */
  formats?: LocaleFormats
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
  /**
   * Formats a message to text. Tags in the message appear as text; use {@link LocaleContext.formatRich} to render them.
   * Never throws and never returns the id: a missing value renders empty and the English source is the last resort.
   */
  formatMessage(descriptor: MessageDescriptor, values?: MessageValues): string
  /**
   * Formats a message whose tags render through the supplied functions. Returns the text parts and the tag results in order.
   * A tag without a function appears as text.
   */
  formatRich<T = never>(
    descriptor: MessageDescriptor, values: MessageValues | undefined, tags: MessageTags<T>
  ): Array<string | T>
  date(value: string | number | Date): string
  number(value: number): string
  /** Joins items as a list in the format locale, for example "a, b and c". */
  list(items: readonly string[], options?: { style?: 'long' | 'short' | 'narrow'; type?: 'conjunction' | 'disjunction' | 'unit' }): string
  /** Formats a distance from now in the format locale, for example "in 3 days". */
  relativeTime(
    value: number, unit: Intl.RelativeTimeFormatUnit,
    options?: { numeric?: 'always' | 'auto'; style?: 'long' | 'short' | 'narrow' }
  ): string
  subscribe(listener: () => void): () => void
  update(settings: Partial<LocaleOptions>): Promise<void>
}

/** A locale context its creator can release. Hosts that share one context across mounts own its lifetime. */
export interface DisposableLocaleContext extends LocaleContext {
  dispose(): void
}

const DEFAULT_LOAD_TIMEOUT_MS = 10_000
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/
const INSTANT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?(Z|[+-]\d{2}:\d{2})$/

interface Resolved {
  languages: string[]
  candidates: string[]
  language: string
  formatLocale: string
  timeZone: string
  direction: 'ltr' | 'rtl'
  formats: LocaleFormats
  overrides: Map<string, Map<string, LocaleMessage>>
  loader: CatalogueLoader | undefined
  loadTimeoutMs: number
  onDiagnostic: ((diagnostic: LocaleDiagnostic) => void) | undefined
  // lazily created formatters, valid for this immutable snapshot
  cache?: ReturnType<typeof createIntlCache>
  formatters?: ReturnType<typeof createFormatters>
  engines?: Map<string, Engine>
  numberFormat?: Intl.NumberFormat
  dateTimeFormat?: Intl.DateTimeFormat
  dateOnlyFormat?: Intl.DateTimeFormat
}

type CatalogueState =
  | { state: 'loading'; done: Promise<void> }
  | { state: 'ready'; messages: Map<string, LocaleMessage> }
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

function sanitizeMessages(raw: unknown, namespace: string | undefined): Map<string, LocaleMessage> {
  const result = new Map<string, LocaleMessage>()
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return result
  }
  for (const key of Object.keys(raw)) { // own keys only
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value !== 'string' && !Array.isArray(value)) {
      continue
    }
    if (namespace !== undefined && !key.startsWith(`${namespace}.`)) {
      continue // a catalogue cannot speak for another namespace
    }
    result.set(key, value as LocaleMessage)
  }
  return result
}

function sanitizeOverrides(raw: LocaleOverrides | undefined): Map<string, Map<string, LocaleMessage>> {
  const result = new Map<string, Map<string, LocaleMessage>>()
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
    formats: typeof options.formats === 'object' && options.formats !== null ? options.formats : {},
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


/** One FormatJS instance for one language. Its `messages` hold the single message being formatted. */
interface Engine {
  intl: ReturnType<typeof createIntl>
  messages: Record<string, unknown>
}

/** The outcome of one formatting call: set by the engine's error hook while the call runs. */
interface CallState {
  failed: boolean
  missing?: string
}

type Values = Record<string, unknown>

const MISSING_VALUE = /context variable "([^"]+)" was not provided/
const INHERITED_NAMES = Object.getOwnPropertyNames(Object.prototype)
const MAX_DEFAULTED_VALUES = 64
const TAG_NODE = 8
const NESTED_OPTION_NODES = new Set([5, 6]) // select, plural

/** Tag names an already parsed message uses; a text message is parsed by FormatJS and needs no walk. */
function tagNamesOf(message: PrecompiledMessage, names: Set<string> = new Set()): Set<string> {
  for (const node of message) {
    const type = node['type']
    if (type === TAG_NODE) {
      names.add(String(node['value']))
      const children = node['children']
      if (Array.isArray(children)) {
        tagNamesOf(children as PrecompiledMessage, names)
      }
    } else if (typeof type === 'number' && NESTED_OPTION_NODES.has(type)) {
      const options = node['options']
      if (typeof options === 'object' && options !== null) {
        for (const option of Object.values(options as Record<string, { value?: unknown }>)) {
          if (Array.isArray(option?.value)) {
            tagNamesOf(option.value as PrecompiledMessage, names)
          }
        }
      }
    }
  }
  return names
}

/** Text of a message that cannot be formatted: the source itself, or the literal text of a precompiled one. */
function sourceText(message: LocaleMessage): string {
  if (typeof message === 'string') {
    return message
  }
  // A hand-built tree may hold anything: keep only the literal text of well-formed literal nodes.
  return (Array.isArray(message) ? message : [])
    .map((node: unknown) => {
      if (typeof node !== 'object' || node === null) {
        return ''
      }
      const { type, value } = node as { type?: unknown; value?: unknown }
      return type === 0 && typeof value === 'string' ? value : ''
    })
    .join('')
}

function cleanValues(raw: MessageValues | undefined): Values {
  const values: Values = Object.create(null) as Values
  if (typeof raw !== 'object' || raw === null) {
    return values
  }
  for (const name of Object.keys(raw)) {
    const value: unknown = raw[name]
    if (typeof value === 'string' || typeof value === 'boolean' || typeof value === 'bigint'
      || (typeof value === 'number' && Number.isFinite(value))
      || (value instanceof Date && !Number.isNaN(value.getTime()))) {
      values[name] = value
    }
  }
  return values
}

const textTag = (name: string) => (chunks: readonly unknown[]): string => `<${name}>${chunks.join('')}</${name}>`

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

  function lookup(snapshot: Resolved, candidate: string, key: string): LocaleMessage | undefined {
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

  let call: CallState | undefined

  function engineFor(snapshot: Resolved, language: string): Engine {
    snapshot.engines ??= new Map()
    let engine = snapshot.engines.get(language)
    if (engine === undefined) {
      snapshot.cache ??= createIntlCache()
      const messages: Record<string, unknown> = Object.create(null) as Record<string, unknown>
      engine = {
        messages,
        intl: createIntl({
          locale: language,
          defaultLocale: 'en',
          timeZone: snapshot.timeZone,
          formats: snapshot.formats as never,
          messages: messages as never,
          onError: (error) => {
            const code = (error as { code?: unknown }).code
            if (call === undefined || code === IntlErrorCode.MISSING_TRANSLATION || code === IntlErrorCode.MISSING_DATA) {
              return
            }
            call.failed = true
            const text = String((error as Error).message)
            call.missing ??= MISSING_VALUE.exec(text)?.[1]
          }
        }, snapshot.cache)
      }
      snapshot.engines.set(language, engine)
    }
    return engine
  }

  /** Plurals follow the message language; numbers and dates follow the format locale and the context's zone. */
  function formattersFor(snapshot: Resolved): unknown {
    snapshot.cache ??= createIntlCache()
    if (snapshot.formatters === undefined) {
      const base = createFormatters(snapshot.cache)
      snapshot.formatters = {
        ...base,
        getNumberFormat: (_locale: unknown, options?: Parameters<typeof base.getNumberFormat>[1]) =>
          base.getNumberFormat(snapshot.formatLocale, options),
        getDateTimeFormat: (_locale: unknown, options?: Parameters<typeof base.getDateTimeFormat>[1]) =>
          base.getDateTimeFormat(snapshot.formatLocale, { timeZone: snapshot.timeZone, ...options })
      }
    }
    return snapshot.formatters
  }

  /** Formats one message in one language. Returns undefined when FormatJS reports any error or yields a foreign value. */
  function attempt(
    snapshot: Resolved, language: string, id: string, message: LocaleMessage, values: Values,
    tags: Record<string, TagFunction<unknown>> | undefined, state: CallState
  ): string | unknown[] | undefined {
    if (message === '') {
      return ''
    }
    const engine = engineFor(snapshot, language)
    const produced = new Set<unknown>() // what the host's tag functions returned: the only non-text parts allowed
    const previous = call
    call = state
    engine.messages[id] = message
    try {
      const merged: Values = Object.create(null) as Values
      if (Array.isArray(message)) {
        for (const name of tagNamesOf(message)) {
          merged[name] = textTag(name)
        }
      }
      Object.assign(merged, values)
      if (tags !== undefined) {
        for (const name of Object.keys(tags)) {
          const tag = tags[name]!
          merged[name] = (chunks: ReadonlyArray<string | unknown>) => {
            const out = tag(chunks)
            for (const part of Array.isArray(out) ? out : [out]) {
              produced.add(part)
            }
            return out
          }
        }
      }
      const result = engine.intl.formatMessage(
        { id }, merged as never,
        { ignoreTag: tags === undefined, formatters: formattersFor(snapshot) } as never
      ) as unknown
      if (state.failed) {
        return undefined
      }
      if (typeof result === 'string') {
        return result
      }
      // An inherited name such as `toString` can reach the result as a function or object: refuse it.
      const parts: unknown[] = Array.isArray(result) ? result : [result]
      if (parts.every((part) => typeof part === 'string' || produced.has(part))) {
        return parts
      }
      state.failed = true
      return undefined
    } catch {
      state.failed = true
      return undefined
    } finally {
      delete engine.messages[id]
      call = previous
    }
  }

  /**
   * Formats a message, supplying what the caller lacks. A tag without a function appears as text. For the English
   * source only (`lenient`), a missing value renders empty. FormatJS reports a missing tag like a missing value, so
   * a missing name is first supplied as a tag when tags are in use, and as an empty value if that was the wrong guess.
   */
  function format(
    snapshot: Resolved, language: string, id: string, message: LocaleMessage, values: Values,
    tags: MessageTags<unknown> | undefined, lenient: boolean
  ): string | unknown[] | undefined {
    const supplied: Record<string, TagFunction<unknown>> | undefined = tags === undefined
      ? undefined : Object.assign(Object.create(null) as Record<string, TagFunction<unknown>>, tags)
    const given: Values = Object.create(null) as Values
    if (lenient) {
      for (const name of INHERITED_NAMES) {
        given[name] = '' // an inherited name such as `toString` is a missing value like any other
      }
    }
    Object.assign(given, values)
    let guess: string | undefined
    for (let round = 0; round <= MAX_DEFAULTED_VALUES; round++) {
      const state: CallState = { failed: false }
      const result = attempt(snapshot, language, id, message, given, supplied, state)
      if (result !== undefined) {
        return result
      }
      const name = state.missing
      if (guess !== undefined && name === undefined) {
        delete supplied![guess] // it was a value, not a tag
        if (!lenient) {
          return undefined
        }
        given[guess] = ''
        guess = undefined
      } else if (name !== undefined && !(name in given)) {
        if (supplied !== undefined && !(name in supplied)) {
          supplied[name] = textTag(name)
          guess = name
        } else if (lenient) {
          given[name] = ''
        } else {
          return undefined
        }
      } else {
        return undefined
      }
    }
    return undefined
  }

  function resolveMessage(
    descriptor: MessageDescriptor, rawValues: MessageValues | undefined, tags: MessageTags<unknown> | undefined
  ): string | unknown[] {
    const snapshot = current
    const id = typeof descriptor?.id === 'string' ? descriptor.id : ''
    const namespace = namespaceOf(id)
    const values = cleanValues(rawValues)
    if (namespace !== '' && !disposed) {
      activeNamespaces.add(namespace)
    }
    for (const candidate of activeCandidates(snapshot.candidates)) {
      if (namespace !== '' && !disposed) {
        ensureCatalogue(snapshot, namespace, candidate, lifetime.signal, true)
      }
      const message = lookup(snapshot, candidate, id)
      if (message !== undefined) {
        const result = format(snapshot, candidate, id, message, values, tags, false)
        if (result !== undefined) {
          return result
        }
        report(snapshot, { namespace, key: id, locale: candidate, reason: 'malformed' })
      }
      if (candidate === snapshot.candidates[0] && baseLanguage(candidate) !== 'en') {
        const entry = catalogues.get(`${namespace}\u0000${candidate}`)
        if (snapshot.overrides.get(candidate) !== undefined || (entry !== undefined && entry.state === 'ready')) {
          report(snapshot, { namespace, key: id, locale: candidate, reason: 'missing' })
        }
      }
      if (candidate === 'en') {
        break
      }
    }
    // bundled English source
    const source = descriptor?.defaultMessage
    const english = typeof source === 'string' || Array.isArray(source)
      ? format(snapshot, 'en', id, source, values, tags, true)
      : undefined
    if (english !== undefined) {
      return english
    }
    report(snapshot, { namespace, key: id, locale: 'en', reason: 'malformed' })
    return typeof descriptor?.defaultMessage === 'string' || Array.isArray(descriptor?.defaultMessage)
      ? sourceText(descriptor.defaultMessage)
      : ''
  }

  function formatText(descriptor: MessageDescriptor, values?: MessageValues): string {
    const result = resolveMessage(descriptor, values, undefined)
    return typeof result === 'string' ? result : result.filter((part) => typeof part === 'string').join('')
  }

  function formatRich(
    descriptor: MessageDescriptor, values: MessageValues | undefined, tags: MessageTags<unknown>
  ): unknown[] {
    const result = resolveMessage(descriptor, values, typeof tags === 'object' && tags !== null ? tags : {})
    return typeof result === 'string' ? [result] : result
  }

  function formatList(
    items: readonly string[], options?: { style?: 'long' | 'short' | 'narrow'; type?: 'conjunction' | 'disjunction' | 'unit' }
  ): string {
    const snapshot = current
    return engineFor(snapshot, snapshot.formatLocale).intl.formatList(
      Array.isArray(items) ? items.filter((item) => typeof item === 'string') : [], options
    )
  }

  function formatRelativeTime(
    value: number, unit: Intl.RelativeTimeFormatUnit, options?: { numeric?: 'always' | 'auto'; style?: 'long' | 'short' | 'narrow' }
  ): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return ''
    }
    const snapshot = current
    return engineFor(snapshot, snapshot.formatLocale).intl.formatRelativeTime(value, unit, options)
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
    formatMessage: formatText,
    formatRich: formatRich as LocaleContext['formatRich'],
    list: formatList,
    relativeTime: formatRelativeTime,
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
