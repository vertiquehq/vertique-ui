import { afterEach, expect, it, vi } from 'vitest'
import { Temporal } from 'temporal-polyfill/implementation'
import { createEnglishLocale, type LocaleContext } from '@vertique/ui-core'
import { createLocaleContext } from '@vertique/ui-i18n'
import * as range from '@vertique/ui-time/range'
import type { Bounds, RangeInput, Selection, TimeOptions, TimeService } from '@vertique/ui-time/range'

afterEach(() => {
  vi.unstubAllGlobals()
})

interface RangeApi {
  createTimeService(options?: TimeOptions): Promise<TimeService>
  timeFor(locale: LocaleContext): TimeService
  weekStart(locale: LocaleContext, override?: number): number
}

function callable<K extends keyof RangeApi>(name: K): RangeApi[K] {
  const entry = Reflect.get(range, name)
  expect(entry, name).toBeTypeOf('function')
  return entry as RangeApi[K]
}

async function withCivilServices(check: (time: TimeService) => void) {
  const create = callable('createTimeService')
  for (const native of [Temporal, undefined]) {
    vi.stubGlobal('Temporal', native)
    const fallback = vi.fn(async () => Temporal)
    const time = await create({ fallback })
    expect(time.civilAvailable).toBe(true)
    check(time)
    expect(fallback).toHaveBeenCalledTimes(native ? 0 : 1)
    expect(Reflect.get(globalThis, 'Temporal')).toBe(native)
  }
}

const now = '2027-01-02T12:00:00.123456Z'
const field = 'created'
const extras = [{ key: '30d', label: 'Last 30 days', minutes: 43200 }]
const defaults = { now, timeZone: 'UTC', firstDayOfWeek: 1 }
const custom = (bounds: Bounds): Selection => ({ field, preset: 'custom', bounds })
const success = (range: Bounds, constrained = false) => ({ ok: true, range, constrained })

// Check the missing upper bound separately from every possible host cutoff.
function checkOpenStart(time: TimeService, input: RangeInput, from: string) {
  const resolve = (before: string) => time.resolveRange({ ...input, fixedBounds: { before } })
  expect(time.resolveRange(input), input.selection.preset).toStrictEqual(success({ from }))
  for (const before of ['2027-01-02T11:59:59Z', now, '2027-01-02T12:05:00Z']) {
    expect(resolve(before), before).toStrictEqual(success({ from, before }, true))
  }
  for (const before of [from, '2026-01-01T00:00:00Z']) {
    expect(resolve(before), before).toStrictEqual({ ok: false, error: 'empty' })
  }
}

function checkElapsed(time: TimeService) {
  for (const [preset, from] of [
    ['15m', '2027-01-02T11:45:00.123456Z'],
    ['1h', '2027-01-02T11:00:00.123456Z'],
    ['24h', '2027-01-01T12:00:00.123456Z'],
    ['7d', '2026-12-26T12:00:00.123456Z']
  ] as const) {
    checkOpenStart(time, { ...defaults, selection: { field, preset } }, from)
  }
  const selection = { field, preset: 'extra', key: '30d' } as const
  checkOpenStart(time, { ...defaults, selection, extras }, '2026-12-03T12:00:00.123456Z')
  for (const invalid of [[], [...extras, ...extras], ...[0, -1, 0.5, 2 ** 53].map(minutes => [{ ...extras[0], minutes }])]) {
    expect(time.resolveRange({ ...defaults, selection, extras: invalid })).toStrictEqual({ ok: false, error: 'configuration' })
  }
  const reserved = { ...extras[0], key: 'today' }
  expect(time.resolveRange({ ...defaults, selection: { ...selection, key: reserved.key }, extras: [reserved] }))
    .toStrictEqual({ ok: false, error: 'configuration' })
  const acrossGap = { now: '2026-03-29T21:00:00.000001Z', timeZone: 'Europe/Helsinki' }
  expect(time.resolveRange({ ...defaults, ...acrossGap, selection: { field, preset: '24h' } }))
    .toStrictEqual(success({ from: '2026-03-28T21:00:00.000001Z' }))
}

it('exact 24h arithmetic', async () => {
  await withCivilServices(checkElapsed)
})

it('Civil day', async () => {
  await withCivilServices(time => {
    const timeZone = 'Europe/Helsinki'
    const from = '2026-03-28T22:00:00Z'
    const before = '2026-03-29T21:00:00Z'
    expect(time.toInstant('2026-03-29T00:00', timeZone)).toBe(from)
    expect(time.toInstant('2026-03-30T00:00', timeZone)).toBe(before)
    expect(time.resolveRange({ ...defaults, timeZone, now: '2026-03-30T12:00:00Z', selection: { field, preset: 'yesterday' } }))
      .toStrictEqual(success({ from, before }))
    // A skipped midnight moves to the first hour of the day.
    expect(time.resolveRange({ ...defaults, timeZone: 'America/Sao_Paulo', now: '2018-11-04T12:00:00Z', selection: { field, preset: 'today' } }))
      .toStrictEqual(success({ from: '2018-11-04T03:00:00Z' }))
    expect(time.resolveRange({ ...defaults, timeZone: 'Pacific/Apia', now: '2011-12-30T18:00:00Z', selection: { field, preset: 'yesterday' } }).ok)
      .toBe(false)
  })
})

it('Transition policy', async () => {
  await withCivilServices(time => {
    const zone = 'America/New_York'
    expect(time.toInstant('2026-11-01T01:30', zone)).toBe('2026-11-01T05:30:00Z')
    expect(time.toInstant('2026-03-08T02:30', zone)).toBe('2026-03-08T07:30:00Z')
    expect(time.wallTime('2026-03-08T07:30:00Z', zone)).toBe('2026-03-08T03:30:00')
    const from = '2026-11-01T06:30:00Z'
    expect(time.wallTime(from, zone)).toBe('2026-11-01T01:30:00')
    expect(time.resolveRange({ ...defaults, timeZone: zone, selection: custom({ from }) })).toStrictEqual(success({ from }))
  })
})

it('Non-hour shift', async () => {
  await withCivilServices(time => {
    const zone = 'Australia/Lord_Howe'
    const instant = time.toInstant('2026-10-04T02:15:00.000001', zone)
    expect(instant).toBe('2026-10-03T15:45:00.000001Z')
    expect(time.wallTime(instant!, zone)).toBe('2026-10-04T02:45:00.000001')
  })
})

const first = '0001-01-01T00:00:00Z'
const last = '9999-12-31T23:59:59.999999Z'
const unknownZone = 'Mars/Olympus'
const invalidWire = [
  '2027-01-01', '2027-01-01T12:00Z', '2027-01-01T12:00:00', '2027-01-01T12:00:60Z',
  '2027-01-01T24:00:00Z', '2027-01-01T12:00:00.1234567Z', '2027-02-29T00:00:00Z',
  '1900-02-29T00:00:00Z', '2027-04-31T00:00:00Z', '2027-01-01T12:00:00+18:01',
  '2027-01-01T12:00:00-19:00', '2027-01-01T12:00:00+05:60', '2027-01-01T12:00:00+0100',
  '0001-01-01T00:00:00+00:01', '9999-12-31T23:59:59-00:01', '0000-01-01T00:00:00Z',
  '+010000-01-01T00:00:00Z', '2027-01-01T12:00:00Z[UTC]', ' ' + now, now + '\n'
]

function checkExactBounds(time: TimeService) {
  const resolve = (bounds: Bounds, fixedBounds?: Bounds) =>
    time.resolveRange({ ...defaults, selection: custom(bounds), fixedBounds })
  const previous = '1969-12-31T23:59:59.999998Z'
  const next = '1969-12-31T23:59:59.999999Z'
  const any = { field, preset: 'any' } as const
  expect(time.resolveRange({ ...defaults, selection: any })).toStrictEqual(success({}))
  expect(time.resolveRange({ ...defaults, selection: any, fixedBounds: { from: next } }))
    .toStrictEqual(success({ from: next }, true))
  expect(resolve({ from: first, before: last })).toStrictEqual(success({ from: first, before: last }))
  expect(resolve({ from: '0001-01-01T18:00:00+18:00', before: '9999-12-31T05:59:59.999999-18:00' }))
    .toStrictEqual(success({ from: first, before: last }))
  expect(resolve({ from: '0099-12-31T23:59:59.100000Z' })).toStrictEqual(success({ from: '0099-12-31T23:59:59.1Z' }))
  expect(resolve({ before: '2000-02-29T00:15:00.000001+05:45' })).toStrictEqual(success({ before: '2000-02-28T18:30:00.000001Z' }))
  expect(resolve({ from: previous, before: next })).toStrictEqual(success({ from: previous, before: next }))
  expect(resolve({ from: first, before: next }, { from: previous, before: last }))
    .toStrictEqual(success({ from: previous, before: next }, true))
  expect(resolve({ from: previous, before: last }, { from: first, before: next }))
    .toStrictEqual(success({ from: previous, before: next }, true))
  expect(resolve({ from: previous, before: next }, { from: first, before: last }))
    .toStrictEqual(success({ from: previous, before: next }, true))
  expect(resolve({ before: next }, { from: next })).toStrictEqual({ ok: false, error: 'empty' })
  expect(resolve({}).ok).toBe(false)
  for (const before of [next, previous]) {
    expect(resolve({ from: next, before })).toStrictEqual({ ok: false, error: 'order' })
    expect(resolve({ from: first }, { from: next, before })).toStrictEqual({ ok: false, error: 'order' })
  }
  for (const value of invalidWire) {
    expect(resolve({ from: value }).ok, value).toBe(false)
    expect(resolve({ from: first }, { before: value }).ok, value).toBe(false)
    expect(time.resolveRange({ ...defaults, now: value, selection: { field, preset: '1h' } }).ok, value).toBe(false)
    expect(time.wallTime(value, 'UTC'), value).toBeUndefined()
  }
  const selection = { field, preset: '15m' } as const
  expect(time.resolveRange({ ...defaults, now: first, selection })).toStrictEqual({ ok: false, error: 'overflow' })
  expect(time.resolveRange({ ...defaults, timeZone: unknownZone, selection })).toStrictEqual({ ok: false, error: 'configuration' })
  for (const firstDayOfWeek of [0, 8, 1.5, NaN]) {
    expect(time.resolveRange({ ...defaults, firstDayOfWeek, selection })).toStrictEqual({ ok: false, error: 'configuration' })
  }
}

it('Limits', async () => {
  await withCivilServices(time => {
    checkExactBounds(time)
    for (const value of [first, last]) {
      const wall = value.slice(0, -1)
      expect(time.wallTime(value, 'UTC')).toBe(wall)
      expect(time.toInstant(wall, 'UTC')).toBe(value)
    }
    expect(time.toInstant('10000-01-01T00:00', 'UTC')).toBeUndefined()
    expect(time.toInstant('9999-12-31T23:59:59.999999', 'America/New_York')).toBeUndefined()
    expect(time.wallTime(now, unknownZone)).toBeUndefined()
    expect(time.toInstant('2027-01-01T12:30', unknownZone)).toBeUndefined()
    const zone = 'Europe/Helsinki'
    for (const [fraction, trimmed] of [['.123456', '.123456'], ['.123400', '.1234'], ['.000000', ''], ['', '']]) {
      expect(time.wallTime('2027-01-01T10:30:00' + fraction + 'Z', zone)).toBe('2027-01-01T12:30:00' + trimmed)
      expect(time.toInstant('2027-01-01T12:30:00' + fraction, zone)).toBe('2027-01-01T10:30:00' + trimmed + 'Z')
    }
    expect(time.toInstant('2027-01-01T12:30', zone)).toBe('2027-01-01T10:30:00Z')
    for (const wall of [
      '2027-01-01', '2027-01-01 12:30', '2027-01-01T12:30.1', '2027-01-01T12:30:00Z',
      '2027-01-01T12:30+02:00', '2027-01-01T12:30[Europe/Helsinki]', ' 2027-01-01T12:30',
      '2027-01-01T12:30 ', '2027-01-01T24:00', '2027-01-01T12:30:60', '2027-02-29T00:00',
      '2027-01-01T12:30:00.1234567'
    ]) expect(time.toInstant(wall, zone), wall).toBeUndefined()
  })
})

it('Period boundaries', async () => {
  await withCivilServices(time => {
    const midnight = '2027-01-01T00:00:00Z'
    const monday = '2026-12-28T00:00:00Z'
    const friday = { ...defaults, now: '2027-01-01T12:00:00Z' }
    for (const [preset, from, before] of [
      ['yesterday', '2026-12-31T00:00:00Z', midnight],
      ['lastWeek', '2026-12-21T00:00:00Z', monday],
      ['lastMonth', '2026-12-01T00:00:00Z', midnight]
    ] as const) {
      expect(time.resolveRange({ ...friday, selection: { field, preset } })).toStrictEqual(success({ from, before }))
    }
    for (const preset of ['today', 'month', 'year', 'week'] as const) {
      const selection = { field, preset }
      const from = preset === 'week' ? monday : midnight
      expect(time.resolveRange({ ...friday, selection })).toStrictEqual(success({ from }))
      expect(time.resolveRange({ ...defaults, selection, now: from })).toStrictEqual(success({ from }))
      checkOpenStart(time, { ...defaults, selection }, preset === 'today' ? '2027-01-02T00:00:00Z' : from)
    }
    expect(time.resolveRange({ ...friday, firstDayOfWeek: 7, selection: { field, preset: 'week' } }))
      .toStrictEqual(success({ from: '2026-12-27T00:00:00Z' }))
  })
})

it('provider selection and failure', async () => {
  const create = callable('createTimeService')
  const timeFor = callable('timeFor')
  const locale = createEnglishLocale()
  vi.stubGlobal('Temporal', Temporal)
  const unexpected = vi.fn(() => { throw new Error('native support is complete') })
  const native = await create({ fallback: unexpected })
  const input = { ...defaults, selection: { field, preset: '24h' } } as const
  for (const time of [native, native, timeFor(locale)]) {
    expect(time.civilAvailable).toBe(true)
    expect(time.resolveRange(input)).toStrictEqual(success({ from: '2027-01-01T12:00:00.123456Z' }))
  }
  expect(unexpected).not.toHaveBeenCalled()
  expect(Reflect.get(globalThis, 'Temporal')).toBe(Temporal)

  const partial = ['Instant', 'PlainDate', 'PlainDateTime', 'ZonedDateTime'].map(key =>
    Object.create(Temporal, { [key]: { value: undefined } }))
  const rounded = Object.create(Temporal, { Instant: { value: class extends Temporal.Instant {
    static from(value: Parameters<typeof Temporal.Instant.from>[0]) {
      return Temporal.Instant.fromEpochMilliseconds(Temporal.Instant.from(value).epochMilliseconds)
    }
  } } })
  for (const provider of [undefined, ...partial, rounded]) {
    vi.stubGlobal('Temporal', provider)
    const fallback = vi.fn(async () => Temporal)
    const time = await create({ fallback })
    expect(time.toInstant('2026-03-08T02:30', 'America/New_York')).toBe('2026-03-08T07:30:00Z')
    expect(time.wallTime(now, 'UTC')).toBe('2027-01-02T12:00:00.123456')
    expect(fallback).toHaveBeenCalledTimes(1)
    expect(timeFor(locale).civilAvailable).toBe(false)
    expect(Reflect.get(globalThis, 'Temporal')).toBe(provider)
  }

  vi.stubGlobal('Temporal', undefined)
  const failure = { name: 'TimeConfigurationError' }
  await expect(create()).rejects.toMatchObject(failure)
  for (const load of [
    () => { throw new Error('synchronous failure') },
    async () => { throw new Error('rejection') },
    ...[undefined, {}, ...partial, rounded].map(value => async () => value)
  ]) {
    const fallback = vi.fn(load)
    const result = create({ fallback })
    await expect(result).rejects.toBeInstanceOf(Error)
    await expect(result).rejects.toMatchObject(failure)
    expect(timeFor(locale).civilAvailable).toBe(false)
    expect(fallback).toHaveBeenCalledTimes(1)
    expect(Reflect.get(globalThis, 'Temporal')).toBeUndefined()
  }
})

it('isolated live locales', async () => {
  const create = callable('createTimeService')
  const timeFor = callable('timeFor')
  vi.stubGlobal('Temporal', undefined)
  const loadA = vi.fn(async () => Object.create(Temporal))
  const loadB = vi.fn(async () => Object.create(Temporal))
  const a = await create({ fallback: loadA })
  const b = await create({ fallback: loadB })
  const settings = { languages: ['en'], formatLocale: 'en-IE', timeZone: 'America/New_York' }
  const originalA = createLocaleContext(settings)
  const originalB = createLocaleContext(settings)
  originalA.number = function (value) {
    expect(this).toBe(originalA)
    return String(value)
  }
  const first = a.withLocale(Object.preventExtensions(originalA))
  const second = b.withLocale(originalB)
  expect(first).not.toBe(originalA)
  expect(second).not.toBe(originalB)
  expect(first.number(7)).toBe('7')
  expect(a).not.toBe(b)
  expect(timeFor(first)).toBe(a)
  expect(timeFor(second)).toBe(b)
  expect(timeFor(originalA).civilAvailable).toBe(false)
  expect(timeFor(originalB).civilAvailable).toBe(false)
  for (const locale of [first, second]) {
    expect(timeFor(locale).toInstant('2026-03-08T02:30', locale.timeZone)).toBe('2026-03-08T07:30:00Z')
  }
  const changedA = vi.fn()
  const changedB = vi.fn()
  const unsubscribe = first.subscribe(changedA)
  second.subscribe(changedB)
  await first.update({ timeZone: 'UTC', formatLocale: 'en-US' })
  expect([originalA.timeZone, first.timeZone, first.formatLocale]).toEqual(['UTC', 'UTC', 'en-US'])
  expect([second.timeZone, second.formatLocale]).toEqual(['America/New_York', 'en-IE'])
  expect(timeFor(first).wallTime('2026-03-08T07:30:00Z', first.timeZone)).toBe('2026-03-08T07:30:00')
  expect(timeFor(second).wallTime('2026-03-08T07:30:00Z', second.timeZone)).toBe('2026-03-08T03:30:00')
  expect(changedA).toHaveBeenCalledTimes(1)
  expect(changedB).not.toHaveBeenCalled()
  unsubscribe()
  await originalA.update({ languages: ['ar'], direction: 'rtl' })
  expect([first.language, first.direction]).toEqual(['ar', 'rtl'])
  expect(changedA).toHaveBeenCalledTimes(1)
  originalA.dispose()
  await first.update({ timeZone: 'Asia/Tokyo' })
  expect(first.timeZone).toBe('UTC')
  await originalB.update({ timeZone: 'Europe/Helsinki' })
  expect(second.timeZone).toBe('Europe/Helsinki')
  expect(changedB).toHaveBeenCalledTimes(1)
  originalB.dispose()
  expect(loadA).toHaveBeenCalledTimes(1)
  expect(loadB).toHaveBeenCalledTimes(1)
  expect(Reflect.get(globalThis, 'Temporal')).toBeUndefined()
})

it('Exact ranges without Temporal', async () => {
  const create = callable('createTimeService')
  vi.stubGlobal('Temporal', undefined)
  await expect(create()).rejects.toMatchObject({ name: 'TimeConfigurationError' })
  const time = callable('timeFor')(createEnglishLocale())
  expect(time.civilAvailable).toBe(false)
  checkElapsed(time)
  checkExactBounds(time)
  const before = '2027-01-02T11:00:00Z'
  const from = '2027-01-02T10:00:00.000001Z'
  const capped = { ...defaults, fixedBounds: { before } }
  expect(time.resolveRange({ ...capped, selection: { field, preset: 'any' } })).toStrictEqual(success({ before }, true))
  expect(time.resolveRange({ ...capped, selection: { field, preset: '24h' } }))
    .toStrictEqual(success({ from: '2027-01-01T12:00:00.123456Z', before }, true))
  expect(time.resolveRange({ ...capped, selection: custom({ from }) })).toStrictEqual(success({ from, before }, true))
  for (const preset of ['today', 'yesterday', 'week', 'lastWeek', 'month', 'lastMonth', 'year'] as const) {
    expect(time.resolveRange({ ...capped, selection: { field, preset } })).toStrictEqual({ ok: false, error: 'configuration' })
  }
  expect(time.wallTime(now, 'UTC')).toBeUndefined()
  expect(time.toInstant('2027-01-01T00:00', 'UTC')).toBeUndefined()
})

it('Locale week data', async () => {
  const weekStart = callable('weekStart')
  const english = createEnglishLocale()
  expect(english.formatLocale).toBe('en')
  const locale = createLocaleContext({ languages: ['en'], formatLocale: 'en-IE' })
  const legacy = { ...english, language: 'en-US', formatLocale: undefined }
  class Locale extends Intl.Locale {}
  const info = function (this: Intl.Locale) { return { firstDay: this.region === 'IE' ? 1 : 7 } }
  Object.defineProperties(Locale.prototype, {
    getWeekInfo: { value: info, configurable: true },
    weekInfo: { value: { firstDay: 6 }, configurable: true }
  })
  vi.stubGlobal('Intl', Object.assign(Object.create(Intl), { Locale }))
  expect(weekStart(locale)).toBe(1)
  expect(weekStart(legacy)).toBe(7)
  await expect(locale.update({ formatLocale: 'en-US', timeZone: unknownZone })).rejects.toThrow()
  expect(locale.formatLocale).toBe('en-IE')
  expect(weekStart(locale)).toBe(1)
  await locale.update({ formatLocale: 'en-US' })
  expect([locale.language, locale.formatLocale]).toEqual(['en', 'en-US'])
  expect(weekStart(locale)).toBe(7)
  expect(weekStart(locale, 1)).toBe(1)
  Object.defineProperty(Locale.prototype, 'getWeekInfo', { value: undefined })
  expect(weekStart(locale)).toBe(6)
  Object.defineProperty(Locale.prototype, 'weekInfo', { value: undefined })
  expect(weekStart(locale)).toBe(1)
  expect(weekStart(locale, 7)).toBe(7)
  for (const override of [0, 8, 1.5, NaN]) expect(() => weekStart(locale, override)).toThrow(RangeError)
  locale.dispose()
})

it('Slow clock across time fields', async () => {
  const slow = { ...defaults, now: '2027-01-02T11:55:00Z' }
  const from = '2027-01-02T10:55:00Z'
  const before = '2027-01-02T12:05:00Z'
  const record = '2027-01-02T11:58:00Z'
  function check(time: TimeService) {
    for (const field of ['created', 'updated', 'completed']) {
      const selection = { field, preset: '1h' } as const
      const open = time.resolveRange({ ...slow, selection })
      expect(open).toStrictEqual(success({ from }))
      expect(open.ok && open.range.from! <= record && !('before' in open.range)).toBe(true)
      expect(time.resolveRange({ ...slow, selection, fixedBounds: { before } })).toStrictEqual(success({ from, before }, true))
      expect(time.resolveRange({ ...slow, selection, fixedBounds: { before: from } })).toStrictEqual({ ok: false, error: 'empty' })
      const exact = { from, before: slow.now }
      const closed = time.resolveRange({ ...slow, selection: { field, preset: 'custom', bounds: exact } })
      expect(closed).toStrictEqual(success(exact))
      expect(closed.ok && closed.range.before! <= record).toBe(true)
    }
  }
  await withCivilServices(time => {
    check(time)
    expect(time.resolveRange({ ...slow, selection: { field: 'created', preset: 'yesterday' } }))
      .toStrictEqual(success({ from: '2027-01-01T00:00:00Z', before: '2027-01-02T00:00:00Z' }))
    expect(time.resolveRange({ ...slow, selection: { field: 'updated', preset: 'today' } }))
      .toStrictEqual(success({ from: '2027-01-02T00:00:00Z' }))
  })
  vi.stubGlobal('Temporal', undefined)
  check(callable('timeFor')(createEnglishLocale()))
})
