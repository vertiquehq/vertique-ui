import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLocaleContext } from '../../main/ts/locale.js'
import type { CatalogueLoader, LocaleDiagnostic } from '../../main/ts/locale.js'
import { lookupCandidates, lookupChain } from '../../main/ts/locale-resolve.js'

afterEach(() => {
  vi.useRealTimers()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

describe('language resolution', () => {
  it('canonicalizes, ignores invalid tags and deduplicates', () => {
    const locale = createLocaleContext({ languages: ['not a tag', 'FI-fi', '*', 'fi-FI', 'de'] })
    expect(locale.language).toBe('fi-FI')
    expect(lookupCandidates(['fi-FI', 'de'])).toEqual(['fi-FI', 'fi', 'de'])
  })

  it('implements RFC 4647 lookup truncation', () => {
    expect(lookupChain('zh-Hant-TW')).toEqual(['zh-Hant-TW', 'zh-Hant', 'zh'])
    expect(lookupChain('de-DE-x-private')).toEqual(['de-DE-x-private', 'de-DE', 'de'])
    expect(lookupChain('en')).toEqual(['en'])
  })

  it('falls back to the inherited language, then English', () => {
    expect(createLocaleContext({ languages: [], inheritedLanguage: 'sv' }).language).toBe('sv')
    expect(createLocaleContext({ languages: ['%%%'] , inheritedLanguage: 'sv-SE' }).language).toBe('sv-SE')
    const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', { value: { languages: [] }, configurable: true })
    try {
      expect(createLocaleContext({}).language).toBe('en')
    } finally {
      if (original === undefined) {
        delete (globalThis as { navigator?: unknown }).navigator
      } else {
        Object.defineProperty(globalThis, 'navigator', original)
      }
    }
  })

  it('derives direction from the script and honours an explicit direction', () => {
    expect(createLocaleContext({ languages: ['ar'] }).direction).toBe('rtl')
    expect(createLocaleContext({ languages: ['he-IL'] }).direction).toBe('rtl')
    expect(createLocaleContext({ languages: ['fa'] }).direction).toBe('rtl')
    expect(createLocaleContext({ languages: ['fi'] }).direction).toBe('ltr')
    expect(createLocaleContext({ languages: ['ar'], direction: 'ltr' }).direction).toBe('ltr')
    expect(createLocaleContext({ languages: ['en'], direction: 'rtl' }).direction).toBe('rtl')
  })

  it('pins an explicit time zone and fails an invalid one with an actionable message', () => {
    expect(createLocaleContext({ timeZone: 'Europe/Helsinki' }).timeZone).toBe('Europe/Helsinki')
    expect(() => createLocaleContext({ timeZone: 'Mars/Olympus' })).toThrow(/IANA zone/)
    expect(createLocaleContext({}).timeZone).toBeTypeOf('string')
  })

  it('keeps contexts independent', () => {
    const a = createLocaleContext({ languages: ['fi'], timeZone: 'Europe/Helsinki' })
    const b = createLocaleContext({ languages: ['de'], timeZone: 'UTC' })
    expect([a.language, b.language]).toEqual(['fi', 'de'])
    expect([a.timeZone, b.timeZone]).toEqual(['Europe/Helsinki', 'UTC'])
  })
})

describe('messages', () => {
  it('returns the bundled English with named arguments when nothing else applies', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    expect(locale.t('inbox.title', 'Inbox')).toBe('Inbox')
    expect(locale.t('inbox.count', 'Open {count} tasks for {name}', { count: 3, name: 'Ana' }))
      .toBe('Open 3 tasks for Ana')
  })

  it('formats plural, exact, offset-free pound and select in the message language', () => {
    const en = createLocaleContext({ languages: ['en'] })
    const message = '{count, plural, =0 {No tasks} one {# task} other {# tasks}}'
    expect(en.t('inbox.n', message, { count: 0 })).toBe('No tasks')
    expect(en.t('inbox.n', message, { count: 1 })).toBe('1 task')
    expect(en.t('inbox.n', message, { count: 1234 })).toBe('1,234 tasks')
    expect(en.t('inbox.s', '{kind, select, a {Alpha} other {Other}}', { kind: 'a' })).toBe('Alpha')
    expect(en.t('inbox.s', '{kind, select, a {Alpha} other {Other}}', { kind: '<img onerror=x>' })).toBe('Other')
    expect(en.t('inbox.o', '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}', { n: 2 })).toBe('2nd')
  })

  it('formats numbers with the format locale, not the language', () => {
    const locale = createLocaleContext({ languages: ['en'], formatLocale: 'de-DE' })
    expect(locale.t('inbox.n', 'Total {n}', { n: 1234.5 })).toBe('Total 1.234,5')
    expect(locale.number(1234.5)).toBe('1.234,5')
  })

  it('treats arguments and results as plain text: no HTML interpretation and no recursive expansion', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    const hostile = '<script>alert(1)</script>{other}'
    expect(locale.t('inbox.x', 'Hello {name}', { name: hostile })).toBe(`Hello ${hostile}`)
  })

  it('supports apostrophe quoting', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    expect(locale.t('inbox.q', "It''s '{literal}'")).toBe("It's {literal}")
    expect(locale.t('inbox.q', "Don't")).toBe("Don't")
  })

  it('uses a missing argument as empty text in bundled English and keeps going', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    expect(locale.t('inbox.m', 'Hello {name}!')).toBe('Hello !')
  })

  it('ignores unsafe argument values', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    const args = { name: { toString: () => 'x' }, n: Infinity } as unknown as Record<string, string | number>
    expect(locale.t('inbox.m', 'A {name} B {n}', args)).toBe('A  B ')
  })

  it('returns the raw English source when it is itself malformed, reporting it once', () => {
    const diagnostics: LocaleDiagnostic[] = []
    const locale = createLocaleContext({ languages: ['en'], onDiagnostic: (d) => diagnostics.push(d) })
    expect(locale.t('inbox.bad', 'Broken {oops')).toBe('Broken {oops')
    expect(locale.t('inbox.bad', 'Broken {oops')).toBe('Broken {oops')
    expect(diagnostics).toEqual([{ namespace: 'inbox', key: 'inbox.bad', locale: 'en', reason: 'malformed' }])
  })

  it('rejects too-long and deeply nested messages as malformed', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    expect(locale.t('inbox.long', 'x'.repeat(5000))).toBe('x'.repeat(5000))
    const nested = '{a, select, x {'.repeat(10) + 'v' + '} other {}}'.repeat(10)
    expect(locale.t('inbox.deep', nested, { a: 'x' })).toBe(nested)
  })
})

describe('overrides and catalogues', () => {
  it('prefers the first language that has the string; a later override cannot eclipse it', async () => {
    const load: CatalogueLoader = async (_ns, language) => language === 'fi'
      ? { 'inbox.title': 'Saapuneet' } : undefined
    const locale = createLocaleContext({
      languages: ['fi-FI', 'de'],
      overrides: { de: { 'inbox.title': 'Posteingang' } },
      load
    })
    expect(locale.t('inbox.title', 'Inbox')).toBe('Posteingang') // Finnish not loaded yet
    await tick()
    expect(locale.t('inbox.title', 'Inbox')).toBe('Saapuneet')
  })

  it('applies a host override before the package text of the same language', async () => {
    const locale = createLocaleContext({
      languages: ['fi'],
      overrides: { fi: { 'inbox.title': 'Oma otsikko' } },
      load: async () => ({ 'inbox.title': 'Saapuneet' })
    })
    await tick()
    expect(locale.t('inbox.title', 'Inbox')).toBe('Oma otsikko')
  })

  it('falls through a failed, malformed or incomplete chunk to the next language and English', async () => {
    const diagnostics: LocaleDiagnostic[] = []
    const locale = createLocaleContext({
      languages: ['fi', 'sv', 'de'],
      onDiagnostic: (d) => diagnostics.push(d),
      load: async (_ns, language) => {
        if (language === 'fi') {
          throw new Error('chunk 404')
        }
        if (language === 'sv') {
          return { 'inbox.title': 'Broken {', 'inbox.other': 'Annat' } as Record<string, string>
        }
        return { 'inbox.title': 'Posteingang' } as Record<string, string>
      }
    })
    locale.t('inbox.title', 'Inbox')
    await tick()
    expect(locale.t('inbox.title', 'Inbox')).toBe('Posteingang')
    expect(locale.t('inbox.other', 'Other')).toBe('Annat')
    expect(locale.t('inbox.unknown', 'Unknown')).toBe('Unknown')
    expect(diagnostics.map((d) => d.reason)).toContain('load-failed')
    expect(diagnostics.some((d) => d.locale === 'sv' && d.reason === 'malformed')).toBe(true)
    for (const diagnostic of diagnostics) {
      expect(Object.keys(diagnostic).sort()).toEqual(['key', 'locale', 'namespace', 'reason'])
    }
  })

  it('treats a translation with an unknown placeholder as unusable and falls back', async () => {
    const locale = createLocaleContext({
      languages: ['fi'],
      load: async () => ({ 'inbox.n': 'Avoimia {count} ja {extra}' })
    })
    locale.t('inbox.n', 'Open {count}', { count: 2 })
    await tick()
    expect(locale.t('inbox.n', 'Open {count}', { count: 2 })).toBe('Open 2')
  })

  it('stops at an English preference and ignores later languages', async () => {
    const load = vi.fn<CatalogueLoader>(async (_ns, language) => language === 'de' ? { 'inbox.title': 'Posteingang' } : undefined)
    const locale = createLocaleContext({ languages: ['en-GB', 'de'], load })
    locale.t('inbox.title', 'Inbox')
    await tick()
    expect(locale.t('inbox.title', 'Inbox')).toBe('Inbox')
    expect(load.mock.calls.map((call) => call[1])).toEqual(['en-GB', 'en'])
  })

  it('uses plural rules of the message language', async () => {
    const locale = createLocaleContext({
      languages: ['ar'],
      load: async () => ({
        'inbox.n': '{n, plural, zero {صفر} one {واحد} two {اثنان} few {قليل} many {كثير} other {آخر}}'
      })
    })
    locale.t('inbox.n', '{n}', { n: 2 })
    await tick()
    expect(locale.t('inbox.n', '{n}', { n: 2 })).toBe('اثنان')
    expect(locale.t('inbox.n', '{n}', { n: 11 })).toBe('كثير')
  })

  it('loads only the namespaces in use, once per namespace and language', async () => {
    const load = vi.fn<CatalogueLoader>(async () => ({}))
    const locale = createLocaleContext({ languages: ['fi'], load })
    locale.t('inbox.a', 'A')
    locale.t('inbox.b', 'B')
    locale.t('tasks.a', 'A')
    locale.t('flat', 'no namespace')
    await tick()
    expect(load.mock.calls.map((call) => `${call[0]}:${call[1]}`).sort()).toEqual(['inbox:fi', 'tasks:fi'])
  })

  it('ignores catalogue entries outside the loaded namespace and non-string or oversized values', async () => {
    const locale = createLocaleContext({
      languages: ['fi'],
      load: async () => ({
        'inbox.ok': 'Hyvä',
        'tasks.sneaky': 'Hijacked',
        'inbox.number': 5 as unknown as string,
        'inbox.huge': 'x'.repeat(5000)
      })
    })
    locale.t('inbox.ok', 'OK')
    await tick()
    expect(locale.t('inbox.ok', 'OK')).toBe('Hyvä')
    expect(locale.t('tasks.sneaky', 'Original')).toBe('Original')
    expect(locale.t('inbox.number', 'Num')).toBe('Num')
    expect(locale.t('inbox.huge', 'Huge')).toBe('Huge')
  })

  it('never lets a loader name escape through the key', async () => {
    const load = vi.fn<CatalogueLoader>(async () => ({}))
    const locale = createLocaleContext({ languages: ['fi'], load })
    locale.t('../etc.passwd', 'x')
    await tick()
    locale.t('a/b.c', 'x')
    locale.t('.hidden', 'x')
    expect(load).not.toHaveBeenCalled()
    expect(locale.t('../etc.passwd', 'x')).toBe('x')
  })

  it('times out a hanging load and keeps rendering English', async () => {
    vi.useFakeTimers()
    const locale = createLocaleContext({
      languages: ['fi'], loadTimeoutMs: 50, load: () => new Promise(() => {})
    })
    expect(locale.t('inbox.title', 'Inbox')).toBe('Inbox')
    await vi.advanceTimersByTimeAsync(60)
    expect(locale.t('inbox.title', 'Inbox')).toBe('Inbox')
  })

  it('aborts loader signals on disposal', async () => {
    let signal: AbortSignal | undefined
    const locale = createLocaleContext({
      languages: ['fi'], load: (_n, _l, s) => { signal = s; return new Promise(() => {}) }
    })
    locale.t('inbox.title', 'Inbox')
    await tick()
    expect(signal?.aborted).toBe(false)
    locale.dispose()
    expect(signal?.aborted).toBe(true)
  })
})

describe('reactive switching', () => {
  it('notifies subscribers on commit and updates language, direction and zone atomically', async () => {
    const locale = createLocaleContext({ languages: ['en'], timeZone: 'UTC' })
    const seen: Array<[string, string, string]> = []
    locale.subscribe(() => seen.push([locale.language, locale.direction, locale.timeZone]))
    await locale.update({ languages: ['ar'], timeZone: 'Asia/Dubai' })
    expect(seen).toEqual([['ar', 'rtl', 'Asia/Dubai']])
  })

  it('notifies when a catalogue arrives so views rerender', async () => {
    const locale = createLocaleContext({ languages: ['fi'], load: async () => ({ 'inbox.title': 'Saapuneet' }) })
    const listener = vi.fn()
    locale.subscribe(listener)
    expect(locale.t('inbox.title', 'Inbox')).toBe('Inbox')
    await tick()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(locale.t('inbox.title', 'Inbox')).toBe('Saapuneet')
  })

  it('stages a switch: the old language stays until the new catalogue loaded, then commits at once', async () => {
    const gate = deferred<Record<string, string>>()
    const load: CatalogueLoader = (_ns, language) => language === 'de' ? gate.promise : { 'inbox.title': 'Saapuneet' }
    const locale = createLocaleContext({ languages: ['fi'], load })
    locale.t('inbox.title', 'Inbox')
    await tick()
    expect(locale.t('inbox.title', 'Inbox')).toBe('Saapuneet')
    const listener = vi.fn()
    locale.subscribe(listener)
    const switching = locale.update({ languages: ['de'] })
    await tick()
    expect(locale.language).toBe('fi')
    expect(locale.t('inbox.title', 'Inbox')).toBe('Saapuneet')
    expect(listener).not.toHaveBeenCalled()
    gate.resolve({ 'inbox.title': 'Posteingang' })
    await switching
    expect(locale.language).toBe('de')
    expect(locale.t('inbox.title', 'Inbox')).toBe('Posteingang')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('lets the latest selection win and ignores a late completion of an earlier one', async () => {
    const slow = deferred<Record<string, string>>()
    const load: CatalogueLoader = (_ns, language) => language === 'de' ? slow.promise : { 'inbox.title': `t-${language}` }
    const locale = createLocaleContext({ languages: ['en'], load })
    locale.t('inbox.title', 'Inbox')
    await tick()
    const first = locale.update({ languages: ['de'] })
    const second = locale.update({ languages: ['sv'] })
    await second
    expect(locale.language).toBe('sv')
    slow.resolve({ 'inbox.title': 'late' })
    await first
    expect(locale.language).toBe('sv')
    expect(locale.t('inbox.title', 'Inbox')).toBe('t-sv')
  })

  it('composes partial updates made while an earlier one is staged', async () => {
    const slow = deferred<Record<string, string>>()
    const locale = createLocaleContext({
      languages: ['en'], timeZone: 'UTC', load: (_n, l) => l === 'de' ? slow.promise : {}
    })
    locale.t('inbox.title', 'Inbox')
    await tick()
    const first = locale.update({ languages: ['de'] })
    const second = locale.update({ timeZone: 'Europe/Helsinki' })
    slow.resolve({})
    await Promise.all([first, second])
    expect(locale.language).toBe('de')
    expect(locale.timeZone).toBe('Europe/Helsinki')
  })

  it('rejects an invalid zone without changing anything', async () => {
    const locale = createLocaleContext({ languages: ['fi'], timeZone: 'UTC' })
    await expect(locale.update({ timeZone: 'Nowhere/Land', languages: ['de'] })).rejects.toThrow(/IANA/)
    expect(locale.language).toBe('fi')
    expect(locale.timeZone).toBe('UTC')
  })

  it('does not commit or notify after disposal', async () => {
    const gate = deferred<Record<string, string>>()
    const locale = createLocaleContext({ languages: ['en'], load: () => gate.promise })
    locale.t('inbox.title', 'Inbox')
    const listener = vi.fn()
    locale.subscribe(listener)
    const pending = locale.update({ languages: ['de'] })
    locale.dispose()
    gate.resolve({})
    await pending
    expect(locale.language).toBe('en')
    expect(listener).not.toHaveBeenCalled()
    await locale.update({ languages: ['sv'] })
    expect(locale.language).toBe('en')
  })

  it('retries a failed catalogue on the next switch', async () => {
    let fail = true
    const load: CatalogueLoader = async (_ns, language) => {
      if (language === 'fi' && fail) {
        throw new Error('down')
      }
      return { 'inbox.title': `t-${language}` }
    }
    const locale = createLocaleContext({ languages: ['fi'], load })
    locale.t('inbox.title', 'Inbox')
    await tick()
    expect(locale.t('inbox.title', 'Inbox')).toBe('Inbox')
    fail = false
    await locale.update({ languages: ['fi', 'de'] })
    expect(locale.t('inbox.title', 'Inbox')).toBe('t-fi')
  })

  it('a throwing subscriber does not block the others, and unsubscribe works', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const locale = createLocaleContext({ languages: ['en'] })
    const good = vi.fn()
    locale.subscribe(() => { throw new Error('bad') })
    const off = locale.subscribe(good)
    await locale.update({ languages: ['fi'] })
    off()
    await locale.update({ languages: ['sv'] })
    expect(good).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalled()
  })

  it('preserves nothing it does not own: a switch changes presentation only', async () => {
    const locale = createLocaleContext({ languages: ['en'] })
    const before = locale.t('inbox.title', 'Inbox')
    await locale.update({ languages: ['fi'] })
    expect(locale.t('inbox.title', 'Inbox')).toBe(before)
  })
})

describe('formatting', () => {
  const locale = createLocaleContext({ languages: ['en-GB'], timeZone: 'Europe/Helsinki' })

  it('formats instants in the configured zone', () => {
    expect(locale.date('2026-03-29T00:30:00Z')).toBe(locale.date(Date.UTC(2026, 2, 29, 0, 30)))
    expect(locale.date('2026-07-01T10:00:00+00:00')).toContain('13:00')
    expect(locale.date('2026-01-01T10:00:00.123456789Z')).toContain('12:00')
    expect(locale.date(new Date(Date.UTC(2026, 0, 1, 10, 0)))).toContain('12:00')
  })

  it('preserves date-only values across zone changes', () => {
    const east = createLocaleContext({ languages: ['en-GB'], timeZone: 'Pacific/Kiritimati' })
    const west = createLocaleContext({ languages: ['en-GB'], timeZone: 'Pacific/Pago_Pago' })
    expect(east.date('2026-06-15')).toBe(west.date('2026-06-15'))
    expect(east.date('2026-06-15')).toContain('15')
    expect(east.date('2026-06-15')).not.toContain(':')
  })

  it('handles daylight-saving transitions in the zone', () => {
    const before = locale.date('2026-03-29T00:59:00Z') // 02:59 EET
    const after = locale.date('2026-03-29T01:00:00Z') // 04:00 EEST
    expect(before).toContain('02:59')
    expect(after).toContain('04:00')
  })

  it('returns the original text for an unparsable string and empty text for invalid numbers and dates', () => {
    expect(locale.date('yesterday')).toBe('yesterday')
    expect(locale.date('2026-02-30')).toBe('2026-02-30')
    expect(locale.date('2026-01-01T10:00:00')).toBe('2026-01-01T10:00:00')
    expect(locale.date(NaN)).toBe('')
    expect(locale.date(new Date('x'))).toBe('')
  })

  it('formats numbers and refuses non-finite values', () => {
    const fi = createLocaleContext({ languages: ['fi'] })
    expect(fi.number(1234.5)).toMatch(/^1\s234,5$/)
    expect(fi.number(NaN)).toBe('')
    expect(fi.number(Infinity)).toBe('')
  })

  it('changes formats with a switch while exact digits survive', async () => {
    const context = createLocaleContext({ languages: ['en'] })
    expect(context.number(1234567.5)).toBe('1,234,567.5')
    await context.update({ languages: ['de'], formatLocale: 'de-DE' })
    expect(context.number(1234567.5)).toBe('1.234.567,5')
  })
})
