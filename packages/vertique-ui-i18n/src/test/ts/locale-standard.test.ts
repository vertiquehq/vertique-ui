// Message formatting follows ICU MessageFormat as FormatJS implements it. Text packs and precompiled packs
// must render the same, from the context's format locale and time zone.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defineMessages } from '@vertique/ui-core'
import { createLocaleContext } from '../../main/ts/index.js'
import type { LocaleDiagnostic, LocaleFormats, LocaleMessages } from '../../main/ts/index.js'

const FORMATS: LocaleFormats = { number: { price: { style: 'currency', currency: 'EUR' } } }
const INSTANT = Date.UTC(2026, 2, 1, 23, 30) // 2 March 2026, 01:30 in Helsinki

const messages = defineMessages({
  progress: { id: 'demo.progress', defaultMessage: 'Done {share, number, percent}', description: 'Progress share' },
  price: { id: 'demo.price', defaultMessage: 'Total {amount, number, price}', description: 'Order total' },
  due: { id: 'demo.due', defaultMessage: 'Due {when, date, short}', description: 'Due date' },
  place: { id: 'demo.place', defaultMessage: 'Place {n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}', description: 'Rank' },
  help: { id: 'demo.help', defaultMessage: 'Read <b>the guide</b>', description: 'Help text' },
  tasks: { id: 'demo.tasks', defaultMessage: '{count, plural, one {# task} other {# tasks}}', description: 'Task count' }
})

const FINNISH_TEXT: Record<string, string> = {
  'demo.progress': 'Valmis {share, number, percent}',
  'demo.price': 'Yhteensä {amount, number, price}',
  'demo.due': 'Erääntyy {when, date, short}',
  'demo.place': 'Sija {n, selectordinal, other {#.}}',
  'demo.help': 'Lue <b>ohjeet</b>',
  'demo.tasks': '{count, plural, one {# tehtävä} other {# tehtävää}}'
}

const CLI = resolve(import.meta.dirname, '../../../../vertique-ui-build/node_modules/.bin/formatjs')

/** Compiles a text pack the way an application would: `formatjs compile --ast`. */
function compile(pack: Record<string, string>): LocaleMessages {
  const dir = mkdtempSync(join(tmpdir(), 'vq-pack-'))
  try {
    const source = join(dir, 'fi.json')
    const out = join(dir, 'fi.ast.json')
    writeFileSync(source, JSON.stringify(pack))
    execFileSync(CLI, ['compile', '--ast', '--format', 'simple', '--out-file', out, source])
    return JSON.parse(readFileSync(out, 'utf8')) as LocaleMessages
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function finnish(pack: LocaleMessages, diagnostics: LocaleDiagnostic[] = []) {
  return createLocaleContext({
    languages: ['fi-FI', 'en'], timeZone: 'Europe/Helsinki', formats: FORMATS,
    overrides: { fi: pack }, onDiagnostic: (d) => diagnostics.push(d)
  })
}

const intlNumber = (options: Intl.NumberFormatOptions, value: number) => new Intl.NumberFormat('fi-FI', options).format(value)

describe('standard message formatting', () => {
  const packs: Array<[string, () => LocaleMessages]> = [['text', () => FINNISH_TEXT], ['precompiled', () => compile(FINNISH_TEXT)]]

  for (const [kind, pack] of packs) {
    describe(`a Finnish ${kind} pack`, () => {
      const locale = finnish(pack())

      it('formats a percentage, a named currency format and a count as ICU specifies', () => {
        expect(locale.formatMessage(messages.progress, { share: 0.256 }))
          .toBe('Valmis ' + intlNumber({ style: 'percent' }, 0.256))
        expect(locale.formatMessage(messages.price, { amount: 1234.5 }))
          .toBe('Yhteensä ' + intlNumber({ style: 'currency', currency: 'EUR' }, 1234.5))
        expect(locale.formatMessage(messages.tasks, { count: 1 })).toBe('1 tehtävä')
        expect(locale.formatMessage(messages.tasks, { count: 1234 })).toBe('1\u00a0234 tehtävää')
      })

      it('formats a short date in the host zone and an ordinal', () => {
        // FormatJS defines the `short` date style as numeric day, month and two-digit year; 23:30 UTC is already 2 March in Helsinki
        const expected = new Intl.DateTimeFormat('fi-FI', {
          month: 'numeric', day: 'numeric', year: '2-digit', timeZone: 'Europe/Helsinki'
        }).format(INSTANT)
        expect(expected).toBe('2.3.26')
        expect(locale.formatMessage(messages.due, { when: new Date(INSTANT) })).toBe('Erääntyy ' + expected)
        expect(locale.formatMessage(messages.place, { n: 3 })).toBe('Sija 3.')
      })

      it('shows a tag as text, or renders it through a host function', () => {
        expect(locale.formatMessage(messages.help)).toBe('Lue <b>ohjeet</b>')
        const parts = locale.formatRich<{ bold: string }>(messages.help, {}, { b: (chunks) => ({ bold: chunks.join('') }) })
        expect(parts).toEqual(['Lue ', { bold: 'ohjeet' }])
        expect(locale.formatRich(messages.help, {}, {})).toEqual(['Lue <b>ohjeet</b>'])
      })
    })
  }

  it('renders the tags that have a function and shows the others as text, for text and precompiled messages alike', () => {
    const text = { 'demo.two': 'A <b>bold</b> and <i>italic</i> word' }
    for (const pack of [text, compile(text)]) {
      const locale = createLocaleContext({ languages: ['fi', 'en'], overrides: { fi: pack } })
      const parts = locale.formatRich<{ bold: string }>({ id: 'demo.two', defaultMessage: 'EN' }, {}, { b: (chunks) => ({ bold: chunks.join('') }) })
      expect(parts).toEqual(['A ', { bold: 'bold' }, ' and <i>italic</i> word'])
    }
  })

  it('treats a precompiled entry that is not a message as malformed, and a descriptor without English as empty', () => {
    const diagnostics: LocaleDiagnostic[] = []
    const locale = finnish({ 'demo.tasks': [null] as never }, diagnostics)
    expect(locale.formatMessage(messages.tasks, { count: 2 })).toBe('2 tasks')
    expect(diagnostics.map((d) => d.reason)).toContain('malformed')
    expect(locale.formatMessage({ id: 'demo.none' } as never)).toBe('')
  })

  it('never throws for an English source that is a malformed hand-built tree', () => {
    const diagnostics: LocaleDiagnostic[] = []
    const locale = createLocaleContext({ languages: ['en'], onDiagnostic: (d) => diagnostics.push(d) })
    const broken = { id: 'demo.broken', defaultMessage: [null, 5, { type: 0, value: 'ok ' }, { type: 6 }, { type: 0, value: 7 }] as never }
    expect(locale.formatMessage(broken, { n: 1 })).toBe('ok ')
    expect(locale.formatRich(broken, {}, {})).toEqual(['ok '])
    expect(diagnostics).toEqual([{ namespace: 'demo', key: 'demo.broken', locale: 'en', reason: 'malformed' }])
  })

  it('formats the English source with the same standard when no pack applies', () => {
    const locale = createLocaleContext({ languages: ['en'], timeZone: 'Europe/Helsinki', formats: FORMATS })
    expect(locale.formatMessage(messages.place, { n: 22 })).toBe('Place 22nd')
    expect(locale.formatMessage(messages.tasks, { count: 1234 })).toBe('1,234 tasks')
    expect(locale.formatMessage(messages.price, { amount: 5 })).toBe('Total €5.00')
    expect(locale.formatMessage(messages.help)).toBe('Read <b>the guide</b>')
  })

  it('formats date and time skeletons in the context zone', () => {
    const locale = createLocaleContext({ languages: ['en-GB'], timeZone: 'Europe/Helsinki' })
    const skeleton = { id: 'demo.skeleton', defaultMessage: '{when, time, ::Hm} on {when, date, ::yMMMd}' }
    expect(locale.formatMessage(skeleton, { when: new Date(INSTANT) })).toBe('01:30 on 2 Mar 2026')
  })

  it('reports a malformed pack message and falls back to the next language, never to the id or empty text', () => {
    const diagnostics: LocaleDiagnostic[] = []
    const locale = finnish({ 'demo.tasks': '{count, plural, one {# tehtävä}', 'demo.help': 5 as never }, diagnostics)
    expect(locale.formatMessage(messages.tasks, { count: 2 })).toBe('2 tasks')
    expect(diagnostics).toContainEqual({ namespace: 'demo', key: 'demo.tasks', locale: 'fi', reason: 'malformed' })
    expect(locale.formatMessage(messages.help)).toBe('Read <b>the guide</b>')
  })

  it('reports a translation that needs a value the caller did not give', () => {
    const diagnostics: LocaleDiagnostic[] = []
    const locale = finnish({ 'demo.tasks': '{count} ja {extra}' }, diagnostics)
    expect(locale.formatMessage(messages.tasks, { count: 2 })).toBe('2 tasks')
    expect(diagnostics.map((d) => d.reason)).toEqual(['malformed'])
  })

  it('does not read inherited properties as values', () => {
    const locale = createLocaleContext({ languages: ['en'] })
    expect(locale.formatMessage({ id: 'demo.x', defaultMessage: 'A {toString} B {constructor}' })).toBe('A  B ')
  })

  it('keeps two contexts in different languages independent', () => {
    const fi = finnish(FINNISH_TEXT)
    const de = createLocaleContext({
      languages: ['de-DE', 'en'], timeZone: 'Europe/Berlin', formats: FORMATS,
      overrides: { de: { 'demo.tasks': '{count, plural, one {# Aufgabe} other {# Aufgaben}}', 'demo.price': 'Summe {amount, number, price}' } }
    })
    expect(fi.formatMessage(messages.tasks, { count: 3 })).toBe('3 tehtävää')
    expect(de.formatMessage(messages.tasks, { count: 3 })).toBe('3 Aufgaben')
    expect(fi.formatMessage(messages.price, { amount: 1234.5 })).toBe('Yhteensä ' + intlNumber({ style: 'currency', currency: 'EUR' }, 1234.5))
    expect(de.formatMessage(messages.price, { amount: 1234.5 })).toBe('Summe ' + new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(1234.5))
    expect(fi.formatMessage(messages.tasks, { count: 1 })).toBe('1 tehtävä')
  })

  it('formats lists and relative times in the format locale', () => {
    const locale = createLocaleContext({ languages: ['en'], formatLocale: 'fi-FI' })
    expect(locale.list(['a', 'b', 'c'])).toBe(new Intl.ListFormat('fi-FI').format(['a', 'b', 'c']))
    expect(locale.relativeTime(-3, 'day')).toBe(new Intl.RelativeTimeFormat('fi-FI').format(-3, 'day'))
  })
})
