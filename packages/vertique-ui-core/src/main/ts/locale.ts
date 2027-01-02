import type {
  LocaleMessage, MessageDescriptor, MessageTags, MessageValues
} from './message.js'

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
  /** Committed formatting tag, which may differ from the message language. Defaults to language. */
  readonly formatLocale?: string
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
   * A tag without a function appears as text. The English fallback always returns plain text.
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
  /** The fixed English implementation ignores updates. */
  update(settings: Partial<LocaleOptions>): Promise<void>
}

/** A locale context its creator can release. Hosts that share one context across mounts own its lifetime. */
export interface DisposableLocaleContext extends LocaleContext {
  dispose(): void
}

/** Fixed English fallback. The host can replace this through UiContextOptions.locale. */
export function createEnglishLocale(): DisposableLocaleContext {
  const numbers = new Intl.NumberFormat('en')
  const dates = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' })
  const instants = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' })

  function formatMessage({ defaultMessage }: MessageDescriptor, values?: MessageValues): string {
    function substitution(key: string, numeric: boolean): string {
      const value = values && Object.hasOwn(values, key) ? values[key] : undefined
      if (numeric && (typeof value === 'number' || typeof value === 'bigint')) return numbers.format(value)
      return String(value ?? '')
    }
    // Application-authored plain text may also carry simple named placeholders.
    if (typeof defaultMessage === 'string') {
      return defaultMessage.replace(/\{\s*([\w.-]+)\s*(,\s*number\s*)?\}/g,
        (_, key, number) => substitution(key, !!number))
    }
    // Built-in defaults are checked and tokenized at build time.
    return defaultMessage.map(node => {
      const text = String(node.value ?? '')
      return node.type === 0 ? text : substitution(text, node.type === 2)
    }).join('')
  }

  return {
    language: 'en', formatLocale: 'en', direction: 'ltr', timeZone: instants.resolvedOptions().timeZone,
    formatMessage,
    formatRich: (message, values) => [formatMessage(message, values)],
    number: value => Number.isFinite(value) ? numbers.format(value) : '',
    date(value) {
      const only = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      if (typeof value === 'string' && !only && !/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d\d:\d\d)$/.test(value)) return value
      const date = new Date(value)
      if (!Number.isFinite(date.getTime())) return typeof value === 'string' ? value : ''
      if (only && date.toISOString().slice(0, 10) !== value) return value
      return (only ? dates : instants).format(date)
    },
    list: (items, options) => new Intl.ListFormat('en', options).format(items),
    relativeTime: (value, unit, options) => Number.isFinite(value) ? new Intl.RelativeTimeFormat('en', options).format(value, unit) : '',
    subscribe: () => () => {},
    async update() {},
    dispose() {}
  }
}
