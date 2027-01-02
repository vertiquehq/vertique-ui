import { test as base, expect, type Page, type Route } from '@playwright/test'
import { calendarURL, scan, timeHost } from './time-host.js'

const created = { key: 'created', label: 'Created', from: 'createdFrom', before: 'createdBefore' }
const updated = { key: 'updated', label: 'Updated', from: 'updatedFrom', before: 'updatedBefore' }
const noon = '2027-01-02T12:00:00.123456Z'
const unavailable = 'Civil editing requires time support.'
const configuration = 'Check the filter settings.'

// The consumer owns the clock, the locale, and the last committed and applied values.
const script = `
const options = JSON.parse(new URLSearchParams(location.search).get('settings'))
const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = assets + 'ui-design/theme.css'
document.head.append(link)
document.documentElement.classList.add('vq-design')
document.body.style.margin = '0'
const main = document.createElement('main')
main.innerHTML = '<form><label>Before <input></label><vertique-time-range-picker></vertique-time-range-picker>' +
  '<label>After <input></label><button>Apply filters</button></form>'
document.body.append(main)
const form = main.querySelector('form')
const outer = form.querySelector('button')
outer.style.cssFloat = 'right'
outer.style.minBlockSize = '2.5rem'
outer.style.appearance = 'none'
outer.style.background = 'var(--vq-primary, #2470b4)'
outer.style.color = 'var(--vq-on-primary, #fff)'
for (const input of form.querySelectorAll('input')) input.style.minBlockSize = '2.5rem'
form.querySelectorAll('label')[1].style.cssFloat = 'right'
const picker = main.querySelector('vertique-time-range-picker')
const state = window.state = {
  changes: [], zones: [], edits: 0, requests: [], calls: 0, blocked: [], samples: 0, transports: 0
}
let disposed = false
window.ready = (async () => {
  const [time, range, core, i18n] = await Promise.all([
    import(assets + 'ui-time/index.js'), import(assets + 'ui-time/range.js'),
    import(assets + 'ui-core/index.js'), import(assets + 'ui-i18n/index.js')
  ])
  const locale = i18n.createLocaleContext({
    languages: ['en'], formatLocale: options.formatLocale ?? 'en-US', timeZone: options.zone ?? 'UTC',
    overrides: { en: { 'time.unavailable': ${JSON.stringify(unavailable)}, 'time.configuration': ${JSON.stringify(configuration)} } }
  })
  let context
  window.disposeHost = () => {
    disposed = true
    picker.remove()
    context?.dispose()
    locale.dispose()
  }
  window.addEventListener('pagehide', window.disposeHost, { once: true })
  async function load() {
    if (options.loader === 'delayed') await new Promise(resolve => { window.release = resolve })
    return (await import('./temporal.js')).Temporal
  }
  function fallback() {
    state.calls++
    if (options.loader === 'throw') throw Error('private loader details')
    if (options.loader === 'reject') return Promise.reject(Error('private loader details'))
    if (options.loader === 'incompatible') return Promise.resolve({})
    return load()
  }
  const service = await range.createTimeService(options.loader === 'absent' ? {} : { fallback }).catch(error => {
    state.failure = error.name
    return range.timeFor(locale)
  })
  if (disposed) return
  context = core.createUiContext({
    locale: service.withLocale(locale), capabilities: [],
    request: async () => { state.transports++; throw Error('Unexpected request') }
  })
  window.updateLocale = settings => locale.update(settings)
  window.registerCalendar = time.registerCalendar
  if (customElements.get(picker.localName)) throw Error('Import registered the picker')
  time.registerTimeRangePicker?.()
  time.registerTimeRangePicker?.()
  if (customElements.get('vertique-calendar')) throw Error('Registered the calendar eagerly')
  const now = () => { state.samples++; return options.clock }
  Object.assign(picker, { context, now, ...options.props })
  document.addEventListener('vertique-time-range-change', event => {
    if (!event.composed || event.cancelable) throw Error('Invalid range event')
    state.changes.push(structuredClone(event.detail))
    Object.assign(picker, event.detail)
  })
  document.addEventListener('vertique-time-zone-change', event => {
    if (!event.composed || event.cancelable) throw Error('Invalid zone event')
    state.zones.push(event.detail)
  })
  document.addEventListener('input', event => {
    if (event.target === picker && event.composed) state.edits++
  })
  function blocked(event) {
    if (picker.checkValidity?.() !== false) return false
    event.preventDefault()
    event.stopImmediatePropagation()
    state.blocked.push(event.type)
    return true
  }
  let blockedPointer = false
  document.addEventListener('pointerdown', event => {
    blockedPointer = event.target === outer && blocked(event)
  }, true)
  document.addEventListener('click', event => {
    if (event.target === outer && event.detail && blockedPointer) {
      event.preventDefault()
      event.stopImmediatePropagation()
    }
  }, true)
  document.addEventListener('keydown', event => {
    if (event.ctrlKey && event.key === 'Enter') {
      event.preventDefault()
      form.requestSubmit(outer)
    }
  }, true)
  form.addEventListener('submit', event => {
    event.preventDefault()
    if (blocked(event)) return
    const staged = picker.selection
    const result = service.resolveRange({
      selection: staged, now: now(), timeZone: locale.timeZone,
      firstDayOfWeek: range.weekStart(context.locale, picker.firstDayOfWeek),
      fixedBounds: picker.fixedBounds?.[staged.field],
      extras: picker.presets?.filter(item => typeof item === 'object')
    })
    if (!result.ok) throw Error('Invalid listing')
    state.requests.push(result.range)
  })
})()
`

interface Options {
  props?: Record<string, unknown>
  zone?: string
  formatLocale?: string
  clock?: string
  loader?: 'absent' | 'throw' | 'reject' | 'incompatible' | 'delayed'
}

interface Host {
  mount(options?: Options): Promise<void>
  calendar: string
  downloads: string[]
}

async function mount(page: Page, url: string, options: Options = {}) {
  const settings = { clock: noon, ...options, props: { fields: [created], ...options.props } }
  await page.goto(url + '?settings=' + encodeURIComponent(JSON.stringify(settings)))
  if (options.loader !== 'delayed') await page.evaluate(() => (window as any).ready)
}

const test = base.extend<{ host: Host }>({
  host: async ({ page }, use) => {
    const server = await timeHost(page, script, true)
    try {
      await use({
        calendar: await calendarURL(server.url), downloads: server.requests,
        mount: options => mount(page, server.url, options)
      })
      expect((await state(page)).transports).toBe(0)
    } finally { server.close() }
  }
})

test.use({ hasTouch: true, reducedMotion: 'reduce', timezoneId: 'Europe/Helsinki' })

const picker = (page: Page) => page.locator('vertique-time-range-picker')
const trigger = (page: Page) => page.getByRole('button', { name: /Time range/i })
const dialog = (page: Page) => page.getByRole('dialog')
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true })
const input = (page: Page, name: string) => dialog(page).getByRole('textbox', { name, exact: true })
const apply = (page: Page) => dialog(page).getByRole('button', { name: 'Apply', exact: true })
const cancel = (page: Page) => dialog(page).getByRole('button', { name: 'Cancel', exact: true })
const outer = (page: Page) => page.getByRole('button', { name: 'Apply filters' })
const zone = (page: Page) => page.getByRole('combobox', { name: 'Time zone' })
const field = (page: Page) => page.getByRole('combobox', { name: 'Time field' })
const state = (page: Page) => page.evaluate(() => (window as any).state)
const valid = (page: Page) => picker(page).evaluate(el => (el as any).checkValidity())
const set = (page: Page, props: Record<string, unknown>) =>
  picker(page).evaluate((el, props) => { Object.assign(el, props) }, props)
const updateLocale = (page: Page, settings: Record<string, string>) =>
  page.evaluate(settings => (window as any).updateLocale(settings), settings)
const custom = (bounds: Record<string, string>) => ({ preset: 'custom', field: 'created', bounds })

// Leave an inert tag untouched so the first assertion identifies the missing interaction.
async function open(page: Page) {
  if (!await dialog(page).isVisible() && await trigger(page).isVisible()) await trigger(page).press('Enter')
}

async function edit(page: Page) {
  await open(page)
  const choice = radio(page, 'Custom')
  if (await choice.isVisible() && !await choice.isChecked()) await choice.click()
}

test('Zone policy', async ({ host, page, browser }) => {
  await host.mount()
  await open(page)
  expect(await zone(page).isVisible(), 'Offer the browser zone and UTC').toBe(true)
  await expect(zone(page).locator('option')).toHaveText(['Europe/Helsinki', 'UTC'])
  await set(page, { timeZones: ['UTC'] })
  await expect(zone(page)).toHaveCount(0)
  await set(page, { timeZones: ['UTC', 'Asia/Tokyo'] })
  await expect(zone(page).locator('option')).toHaveText(['UTC', 'Asia/Tokyo'])
  await edit(page)
  await input(page, 'Start date').fill('2027-01-01')
  await input(page, 'Start time').fill('10:30:00.123456')
  await zone(page).selectOption({ label: 'Asia/Tokyo' })
  expect((await state(page)).zones).toEqual([{ timeZone: 'Asia/Tokyo' }])
  await expect(zone(page)).toHaveValue('UTC')
  await expect(input(page, 'Start time')).toHaveValue('10:30:00.123456')
  await updateLocale(page, { timeZone: 'Asia/Tokyo' })
  await expect(zone(page)).toHaveValue('Asia/Tokyo')
  await expect(input(page, 'Start time')).toHaveValue('19:30:00.123456')
  await expect(picker(page).getByRole('status').filter({ hasText: /Tokyo/ }).first()).toBeVisible()
  await input(page, 'End date').fill('2027-01-')
  await updateLocale(page, { timeZone: 'UTC' })
  await expect(input(page, 'End date')).toHaveValue('2027-01-')
  expect(await valid(page)).toBe(false)
  expect(await state(page)).toMatchObject({ changes: [], requests: [], calls: 1 })

  const utc = await browser.newPage({ timezoneId: 'UTC' })
  const server = await timeHost(utc, script, true)
  try {
    await mount(utc, server.url)
    await open(utc)
    await expect(radio(utc, 'Last 24 hours')).toBeChecked()
    await expect(zone(utc)).toHaveCount(0)
  } finally { await utc.close(); server.close() }
})

test('Commit or discard', async ({ host, page }) => {
  await host.mount()
  await open(page)
  expect(await page.getByRole('radio', { checked: true, name: 'Last 24 hours' }).count()).toBe(1)
  await expect(field(page)).toHaveCount(0)
  const names = ['Last 15 minutes', 'Last hour', 'Last 24 hours', 'Last 7 days', 'Today', 'Yesterday',
    'This week', 'Last week', 'This month', 'Last month', 'This year', 'Custom']
  const choices = page.locator('input[type="radio"]:visible')
  await expect(choices).toHaveCount(names.length)
  for (const [i, name] of names.entries()) await expect(choices.nth(i)).toHaveAccessibleName(name)
  expect(host.downloads).not.toContain(host.calendar)
  await radio(page, 'Custom').tap()
  await expect(page.getByRole('grid').first()).toBeVisible()
  expect(host.downloads.filter(url => url === host.calendar)).toHaveLength(1)
  const today = page.getByRole('gridcell').and(page.locator('[aria-current="date"]'))
  await today.tap()
  await today.tap()
  await expect(input(page, 'Start date')).toHaveValue('2027-01-02')
  await expect(input(page, 'End date')).toHaveValue('2027-01-02')
  await input(page, 'End date').fill('')
  await input(page, 'Start date').fill('2027-01-03')
  await apply(page).click()
  await expect(dialog(page).getByRole('alert').first()).toBeVisible()
  await cancel(page).click()
  await expect(trigger(page)).toBeFocused()
  await open(page)
  await expect(radio(page, 'Last 24 hours')).toBeChecked()
  expect((await state(page)).changes).toEqual([])
  await radio(page, 'Last hour').click()
  await expect(dialog(page)).toBeHidden()
  expect((await state(page)).changes).toEqual([{
    selection: { field: 'created', preset: '1h' }, resolvedRange: { from: '2027-01-02T11:00:00.123456Z' }
  }])
  const extra = { key: 'half', label: 'Half hour', minutes: 30 }
  await host.mount({ props: { presets: ['1h', extra], defaultPreset: '1h' } })
  await open(page)
  await expect(page.getByRole('radio')).toHaveCount(2)
  await radio(page, 'Half hour').click()
  expect((await state(page)).changes).toEqual([{
    selection: { field: 'created', preset: 'extra', key: 'half' }, resolvedRange: { from: '2027-01-02T11:30:00.123456Z' }
  }])

  for (const props of [
    { fields: [] }, { fields: [created, created] }, { presets: ['24h', '24h'] }, { presets: ['unknown'] },
    { presets: ['today'], defaultPreset: '24h' }, { timeZones: [] }, { firstDayOfWeek: 8 },
    { min: '2027-01-02', max: '2027-01-01' }
  ]) {
    await host.mount({ props })
    await expect(picker(page).getByText(configuration).first()).toBeVisible()
    expect(await valid(page)).toBe(false)
    expect((await state(page)).changes).toEqual([])
  }
})

test('Pinned interval', async ({ host, page }) => {
  const before = '2027-01-03T12:00:00Z'
  await host.mount({ props: { max: '2027-01-05', fixedBounds: { created: { before } } } })
  await open(page)
  const note = picker(page).getByText(/limit|restrict|fixed|constraint/i).first()
  expect(await note.isVisible(), 'Explain the host restriction').toBe(true)
  await edit(page)
  await input(page, 'Start date').fill('2027-01-02')
  await input(page, 'End date').fill('2027-01-04')
  await apply(page).click()
  const bounds = { from: '2027-01-02T00:00:00Z', before: '2027-01-05T00:00:00Z' }
  const resolvedRange = { from: bounds.from, before }
  expect((await state(page)).changes).toEqual([{ selection: custom(bounds), resolvedRange }])
  await expect(trigger(page)).toContainText('2027-01-03T12:00:00')
  await expect(picker(page).getByRole('status')).toContainText('2027-01-03T12:00:00')
  await outer(page).click()
  await open(page)
  await input(page, 'Start date').fill('2027-01-03')
  await input(page, 'Start time').fill('12:00')
  await apply(page).click()
  await expect(dialog(page).getByRole('alert').first()).toBeVisible()
  expect(await valid(page)).toBe(false)
  expect(await state(page)).toMatchObject({ changes: [{ selection: custom(bounds), resolvedRange }], requests: [resolvedRange] })
  await cancel(page).click()
  await set(page, { issues: [
    { parameter: 'createdFrom', message: 'Bad <start>' }, { parameter: 'createdBefore', message: 'Bad <end>' }
  ] })
  await open(page)
  await expect(input(page, 'Start date')).toHaveAccessibleDescription(/Bad <start>/)
  await expect(input(page, 'End date')).toHaveAccessibleDescription(/Bad <end>/)
  await scan(page)
})

test('Custom typing', async ({ host, page }) => {
  await host.mount({ props: { min: '2027-01-01', max: '2027-02-01' } })
  await edit(page)
  expect(await input(page, 'End time').isVisible(), 'Offer an editable exclusive time').toBe(true)
  await apply(page).click()
  await expect(dialog(page).getByRole('alert').first()).toBeVisible()
  await input(page, 'Start date').fill('2026-12-31')
  await apply(page).click()
  await expect(dialog(page).getByRole('alert').first()).toBeVisible()
  await input(page, 'Start date').fill('2027-01-03')
  await input(page, 'Start time').fill('09:05:01.000001')
  await input(page, 'End date').fill('2027-01-04')
  await input(page, 'End time').fill('12:o')
  await apply(page).click()
  await expect(input(page, 'End time')).toHaveValue('12:o')
  await expect(input(page, 'End time')).toHaveAttribute('aria-invalid', 'true')
  await expect(input(page, 'End time')).toHaveAccessibleDescription(/\S/)
  await expect(dialog(page).getByRole('alert').first()).toBeVisible()
  expect((await state(page)).changes).toEqual([])
  await scan(page)
  await input(page, 'End time').fill('00:00')
  await apply(page).click()
  const bounds = { from: '2027-01-03T09:05:01.000001Z', before: '2027-01-04T00:00:00Z' }
  expect((await state(page)).changes).toEqual([{ selection: custom(bounds), resolvedRange: bounds }])
  await expect(trigger(page)).toBeFocused()
  const status = picker(page).getByRole('status')
  await expect(status).toHaveCount(1)
  await expect(status).not.toHaveAttribute('aria-live', 'off')
  await expect(status).not.toHaveAttribute('aria-live', 'assertive')
  await expect(status).toContainText('2027-01-03T09:05:01.000001')
  await expect(status).toContainText('2027-01-04T00:00:00')

  await open(page)
  await input(page, 'End date').fill('')
  await input(page, 'End time').fill('')
  await apply(page).click()
  const start = { from: bounds.from }
  expect((await state(page)).changes[1]).toEqual({ selection: custom(start), resolvedRange: start })
  await expect(status).toContainText(/Since.*09:05:01\.000001/i)

  await open(page)
  await input(page, 'Start time').fill('')
  await input(page, 'Start date').fill('')
  await input(page, 'End date').fill('2027-01-04')
  await input(page, 'End time').fill('13:30')
  await apply(page).click()
  const end = { before: '2027-01-04T13:30:00Z' }
  expect((await state(page)).changes[2]).toEqual({ selection: custom(end), resolvedRange: end })
  expect((await state(page)).changes).toHaveLength(3)
})

test('Popover focus', async ({ host, page }) => {
  await host.mount()
  await picker(page).evaluate(el => (el as HTMLElement).focus())
  if (await trigger(page).isVisible()) {
    await expect(trigger(page)).toBeFocused()
    await expect(trigger(page)).toHaveAccessibleName(/Time range.*Created.*Last 24 hours/i)
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false')
    await page.keyboard.press('Enter')
  }
  expect(await dialog(page).isVisible(), 'Open a non-modal range dialog').toBe(true)
  await expect(dialog(page)).toHaveAccessibleName(/\S/)
  await expect(dialog(page)).not.toHaveAttribute('aria-modal', 'true')
  await expect(trigger(page)).toHaveAttribute('aria-expanded', 'true')
  await expect(radio(page, 'Last 24 hours')).toBeFocused()
  expect(await dialog(page).ariaSnapshot()).toMatch(/radio "Last 24 hours".*\[checked\]/)
  await scan(page)

  for (const exit of ['Escape', 'Tab', 'Shift+Tab', 'outside']) await test.step(exit, async () => {
    await edit(page)
    await expect(page.getByRole('grid').first()).toBeVisible()
    await input(page, 'Start date').fill('wrong')
    const after = page.getByRole('textbox', { name: 'After' })
    if (exit === 'outside') await after.click()
    else if (exit === 'Escape') await page.keyboard.press(exit)
    else {
      for (let i = 0; i < 20 && await dialog(page).isVisible(); i++) await page.keyboard.press(exit)
    }
    await expect(dialog(page)).toBeHidden()
    await expect(trigger(page)).toHaveAttribute('aria-expanded', 'false')
    if (exit === 'Shift+Tab') {
      await expect(trigger(page).or(page.getByRole('textbox', { name: 'Before' })).and(page.locator(':focus'))).toHaveCount(1)
    } else await expect(exit === 'Escape' ? trigger(page) : after).toBeFocused()
    expect(await valid(page)).toBe(true)
    await open(page)
    await expect(radio(page, 'Last 24 hours')).toBeChecked()
    await expect(radio(page, 'Last 24 hours')).toBeFocused()
    await expect(dialog(page).getByRole('alert')).toHaveCount(0)
    expect((await state(page)).changes).toEqual([])
  })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 320, height: 800 })
  await edit(page)
  await expect(page.getByRole('grid')).toHaveCount(1)
  await scan(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await cancel(page).tap()
  await expect(trigger(page)).toBeFocused()
})

test('Custom keeps the calendar announcement when the picker reflects the start', async ({ host, page }) => {
  await host.mount({ clock: '2027-02-01T12:00:00Z' })
  await open(page)
  await radio(page, 'Custom').press('Space')
  const calendar = dialog(page).locator('vertique-calendar')
  await calendar.locator('[aria-current="date"]').press('ArrowLeft')
  await page.keyboard.press('Enter')
  await expect(input(page, 'Start date')).toHaveValue('2027-01-31')
  await expect(input(page, 'End date')).toHaveValue('')
  await expect(calendar.getByRole('status')).toHaveText('Start selected, choose end')

  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  await expect(input(page, 'End date')).toHaveValue('2027-02-01')
  await apply(page).press('Enter')
  const bounds = { from: '2027-01-31T00:00:00Z', before: '2027-02-02T00:00:00Z' }
  expect((await state(page)).changes).toEqual([{ selection: custom(bounds), resolvedRange: bounds }])
})

test('Restored overlap keeps the exact start when the grid supplies the end', async ({ host, page }) => {
  const start = { from: '2026-11-01T06:30:00.123456Z' }
  await host.mount({
    zone: 'America/New_York', clock: '2026-11-02T12:00:00Z',
    props: { selection: custom(start), resolvedRange: start, timeZones: ['America/New_York'] }
  })
  await open(page)
  await expect(input(page, 'Start time')).toHaveValue('01:30:00.123456')
  await page.locator('[data-day="2026-11-02"]').click()
  await apply(page).click()
  const bounds = { ...start, before: '2026-11-03T05:00:00Z' }
  expect((await state(page)).changes).toEqual([{ selection: custom(bounds), resolvedRange: bounds }])
})

test('Restored maximum rejects a microsecond past exclusive midnight', async ({ host, page }) => {
  const settings = { zone: 'Europe/Helsinki', clock: '2026-03-29T12:00:00Z' }
  const max = '2026-03-29'
  const late = { before: '2026-03-29T21:00:00.000001Z' }
  await host.mount({ ...settings, props: { max, selection: custom(late), resolvedRange: late } })
  expect.soft(await valid(page), 'Closed picker').toBe(false)
  await outer(page).click()
  await open(page)
  expect.soft(await valid(page), 'Open picker').toBe(false)
  await apply(page).click()
  expect(await state(page)).toMatchObject({ changes: [], requests: [] })

  const edge = { before: '2026-03-29T21:00:00Z' }
  const committed = { selection: custom(edge), resolvedRange: edge }
  await host.mount({ ...settings, props: { max, ...committed, timeZones: ['Europe/Helsinki', 'Asia/Tokyo'] } })
  expect(await valid(page)).toBe(true)
  await updateLocale(page, { timeZone: 'Asia/Tokyo' })
  expect(await valid(page)).toBe(true)
  await open(page)
  await expect(input(page, 'End time')).toHaveValue(/^06:00(:00)?$/)
  await apply(page).click()
  expect((await state(page)).changes).toEqual([committed])
  expect(await picker(page).evaluate(el => {
    Object.assign(el, { max: '2026-03-28' })
    return (el as any).checkValidity()
  }), 'Tightening the limit takes effect before the next render').toBe(false)
})

test('Only applying a draft preserves its day edge after a zone change', async ({ host, page }) => {
  const bounds = { before: '2027-01-03T00:00:00Z' }
  const committed = { selection: custom(bounds), resolvedRange: bounds }
  for (const accept of [true, false]) {
    await host.mount({ props: { max: '2027-01-02', timeZones: ['UTC', 'Asia/Tokyo'] } })
    await edit(page)
    await input(page, 'End date').fill('2027-01-02')
    await updateLocale(page, { timeZone: 'Asia/Tokyo' })
    await expect(input(page, 'End time')).toHaveValue(/^09:00(:00)?$/)
    await (accept ? apply(page) : cancel(page)).click()
    expect((await state(page)).changes).toEqual(accept ? [committed] : [])
    await set(page, committed)
    expect(await valid(page), 'A fresh restore after Cancel must respect Tokyo midnight').toBe(accept)
  }
})

test('Cancel after a zone change preserves only the committed end', async ({ host, page }) => {
  const bounds = { before: '2027-01-03T00:00:00Z' }
  const props = { max: '2027-01-02', timeZones: ['UTC', 'Asia/Tokyo'], selection: custom(bounds), resolvedRange: bounds }
  await host.mount({ props })
  await open(page)
  await input(page, 'End date').fill('2027-01-02')
  await input(page, 'End time').fill('23:00')
  await updateLocale(page, { timeZone: 'Asia/Tokyo' })
  await expect(input(page, 'End time')).toHaveValue(/^08:00(:00)?$/)
  await cancel(page).click()
  expect(await valid(page)).toBe(true)
  await outer(page).click()
  expect(await state(page)).toMatchObject({ changes: [], requests: [bounds] })
  const discarded = { before: '2027-01-02T23:00:00Z' }
  await set(page, { selection: custom(discarded), resolvedRange: discarded })
  expect.soft(await valid(page), 'Restoring the discarded end must respect Tokyo midnight').toBe(false)

  await host.mount({ props })
  await updateLocale(page, { timeZone: 'Asia/Tokyo' })
  await open(page)
  await expect(input(page, 'End time')).toHaveValue(/^09:00(:00)?$/)
  await input(page, 'Start date').fill('2027-01-02')
  await apply(page).click()
  const edited = { from: '2027-01-01T15:00:00Z', ...bounds }
  expect((await state(page)).changes).toEqual([{ selection: custom(edited), resolvedRange: edited }])
  expect(await valid(page)).toBe(true)
})

test('An equivalent selection echo preserves a partial draft and blocks submission', async ({ host, page }) => {
  const selection = { field: 'created', preset: '24h' }
  await host.mount({ props: { selection } })
  await edit(page)
  await input(page, 'Start date').fill('2027-01-')
  await set(page, { selection: { ...selection }, issues: [] })
  await page.keyboard.press('Control+Enter')
  expect(await state(page)).toMatchObject({ changes: [], requests: [] })
  await expect(input(page, 'Start date')).toHaveValue('2027-01-')
})

test('Equivalent custom instants preserve a partial draft and block submission', async ({ host, page }) => {
  const original = { from: '2027-01-01T10:00:00.1234Z', before: '2027-01-02T00:00:00.00001Z' }
  const echo = { from: '2027-01-01T12:00:00.123400+02:00', before: '2027-01-01T20:00:00.000010-04:00' }
  await host.mount({ props: { selection: custom(original) } })
  await open(page)
  await input(page, 'Start date').fill('2027-01-')
  await set(page, { selection: custom(echo) })
  await page.keyboard.press('Control+Enter')
  expect(await state(page)).toMatchObject({ changes: [], requests: [] })
  await expect(input(page, 'Start date')).toHaveValue('2027-01-')
})

test('Changed, removed and distinct malformed bounds dismiss stale drafts', async ({ host, page }) => {
  const from = '2027-01-01T10:00:00Z'
  const before = '2027-01-02T00:00:00.00001Z'
  for (const [previous, next] of [
    [custom({ from, before }), custom({ from, before: '2027-01-02T00:00:00.000011Z' })],
    [custom({ from, before }), custom({ from })],
    [custom({ from: 'invalid' }), custom({ from: 'also-invalid' })]
  ]) {
    await host.mount({ props: { selection: previous } })
    await open(page)
    await input(page, 'Start date').fill('2027-01-')
    await set(page, { selection: next })
    await expect(dialog(page)).toBeHidden()
    expect(await state(page)).toMatchObject({ changes: [], requests: [] })
  }
})

test('Normalized echoes retain zone edges and exact replay without civil editing', async ({ host, page }) => {
  const bounds = { before: '2027-01-03T00:00:00Z' }
  const selection = custom({ before: '2027-01-03T02:00:00.000000+02:00' })
  const props = { max: '2027-01-02', timeZones: ['UTC', 'Asia/Tokyo'], selection }
  for (const loader of ['absent', undefined] as const) {
    await host.mount({ props, loader })
    expect(await valid(page)).toBe(true)
    await updateLocale(page, { timeZone: 'Asia/Tokyo' })
    await set(page, { selection: custom(bounds) })
    expect(await valid(page)).toBe(true)
    await open(page)
    expect(await valid(page)).toBe(true)
    await apply(page).click()
    await outer(page).click()
    expect((await state(page)).requests).toEqual([bounds])
  }
})

test('Replacing a selection immediately prevents committing a stale draft', async ({ host, page }) => {
  await host.mount({ props: { selection: custom({ from: '2027-01-01T10:00:00Z' }) } })
  await open(page)
  await input(page, 'Start time').fill('11:00')
  await apply(page).evaluate(button => {
    const root = button.getRootNode() as ShadowRoot
    Object.assign(root.host, { selection: { field: 'created', preset: '1h' } })
    ;(button as HTMLButtonElement).click()
  })
  expect((await state(page)).changes).toEqual([])
  await expect(dialog(page)).toBeHidden()
  await expect(trigger(page)).toHaveAccessibleName(/Last hour/)
})

test('Replaced time field cannot commit the removed field from an open draft', async ({ host, page }) => {
  await host.mount()
  await edit(page)
  await input(page, 'Start date').fill('2027-01-01')
  const bounds = { from: '2027-01-02T09:00:00Z' }
  const selection = { ...custom(bounds), field: updated.key }
  await set(page, { fields: [updated], selection, resolvedRange: bounds })
  expect((await state(page)).changes).toEqual([])
  await open(page)
  await apply(page).click()
  expect((await state(page)).changes).toEqual([{ selection, resolvedRange: bounds }])
})

test('Restore today', async ({ host, page }) => {
  const settings = { zone: 'Europe/Helsinki', clock: '2026-03-29T12:00:00Z' }
  await host.mount(settings)
  await edit(page)
  expect(await input(page, 'End date').isVisible(), 'Allow an inclusive end day').toBe(true)
  await input(page, 'Start date').fill('2026-03-29')
  await input(page, 'End date').fill('2026-03-29')
  await apply(page).click()
  const bounds = { from: '2026-03-28T22:00:00Z', before: '2026-03-29T21:00:00Z' }
  const committed = { selection: custom(bounds), resolvedRange: bounds }
  expect((await state(page)).changes).toEqual([committed])

  await host.mount({ ...settings, props: committed })
  await open(page)
  await expect(input(page, 'End date')).toHaveValue('2026-03-30')
  await expect(input(page, 'End time')).toHaveValue(/^00:00(:00)?$/)
  await apply(page).click()
  expect((await state(page)).changes).toEqual([committed])
  await open(page)
  await input(page, 'End time').fill('00:00:00.000001')
  await apply(page).click()
  await expect(dialog(page).getByRole('alert').first()).toBeVisible()
  expect((await state(page)).changes).toEqual([committed])
  await input(page, 'End time').fill('00:00')
  await apply(page).click()
  expect((await state(page)).changes).toEqual([committed, committed])
  await updateLocale(page, { timeZone: 'UTC' })
  await open(page)
  await expect(input(page, 'End date')).toHaveValue('2026-03-29')
  await expect(input(page, 'End time')).toHaveValue(/^21:00(:00)?$/)
  await apply(page).click()
  expect((await state(page)).changes).toEqual([committed, committed, committed])
})

test('Outer Apply', async ({ host, page }) => {
  const selection = { field: 'created', preset: '24h' }
  const resolvedRange = { from: '2027-01-01T12:00:00.123456Z' }
  await host.mount({ props: { selection, resolvedRange } })
  await edit(page)
  const start = input(page, 'Start date')
  if (await start.isVisible()) await start.fill('2027-01-')
  await page.keyboard.press('Control+Enter')
  expect((await state(page)).requests, 'An invalid draft must block keyboard submission').toEqual([])
  await expect(start).toHaveValue('2027-01-')
  await outer(page).click()
  await expect(start).toHaveValue('2027-01-')
  expect(await state(page)).toMatchObject({ changes: [], requests: [] })
  expect((await state(page)).blocked).toContain('pointerdown')
  expect((await state(page)).edits).toBeGreaterThan(0)
  await start.fill('2027-01-01')
  await page.keyboard.press('Control+Enter')
  expect((await state(page)).requests).toEqual([])
  await cancel(page).click()
  await outer(page).click()
  expect(await state(page)).toMatchObject({ changes: [], requests: [resolvedRange] })
  await edit(page)
  await start.fill('2027-01-02')
  await apply(page).click()
  await outer(page).click()
  expect((await state(page)).requests).toEqual([resolvedRange, { from: '2027-01-02T00:00:00Z' }])
})

test('Unavailable time service', async ({ host, page }) => {
  const selection = { field: 'created', preset: '24h' }
  const resolvedRange = { from: '2027-01-01T12:00:00.123456Z' }
  for (const loader of ['absent', 'throw', 'reject', 'incompatible'] as const) await test.step(loader, async () => {
    await host.mount({ loader, props: { selection, resolvedRange } })
    await open(page)
    expect(await picker(page).getByText(unavailable).first().isVisible(), 'Explain unavailable civil editing').toBe(true)
    await expect(radio(page, 'Last 24 hours')).toBeChecked()
    for (const name of ['Today', 'Yesterday', 'This week', 'Last week', 'This month', 'Last month', 'This year', 'Custom']) {
      await expect(radio(page, name)).toBeDisabled()
    }
    await expect(page.getByText('private loader details')).toHaveCount(0)
    await expect(radio(page, 'Last hour')).toBeEnabled()
    await page.keyboard.press('Escape')
    await outer(page).click()
    expect(await state(page)).toMatchObject({
      failure: 'TimeConfigurationError', calls: loader === 'absent' ? 0 : 1, changes: [], requests: [resolvedRange]
    })
    expect(host.downloads).not.toContain(host.calendar)
  })

  await host.mount({ loader: 'delayed', props: { selection, resolvedRange } })
  await page.waitForFunction(() => !!(window as any).release)
  await page.evaluate(async () => {
    const host = window as any
    host.disposeHost()
    host.release()
    await host.ready
  })
  await expect(picker(page)).toHaveCount(0)
  expect(await state(page)).toMatchObject({ calls: 1, requests: [], changes: [], transports: 0 })

  await page.route(host.calendar, route => route.fulfill({
    status: 503, contentType: 'text/javascript', body: 'private server details'
  }), { times: 1 })
  await host.mount({ props: { selection, resolvedRange } })
  await edit(page)
  await expect(dialog(page).getByRole('button', { name: /Reload/ })).toBeVisible()
  await expect(page.getByText(/private server details|chunk-.*\.js/)).toHaveCount(0)
  await input(page, 'Start date').fill('2027-01-02')
  await apply(page).click()
  const bounds = { from: '2027-01-02T00:00:00Z' }
  expect((await state(page)).changes).toEqual([{ selection: custom(bounds), resolvedRange: bounds }])
  expect(host.downloads.filter(url => url === host.calendar)).toHaveLength(1)

  let pending: Route | undefined
  await page.route(host.calendar, route => { pending = route }, { times: 1 })
  await host.mount({ props: { selection, resolvedRange } })
  await edit(page)
  await expect.poll(() => !!pending).toBe(true)
  await picker(page).evaluate(el => { (window as any).detached = el; el.remove() })
  const after = page.getByRole('textbox', { name: 'After' })
  await after.focus()
  await pending!.continue()
  await page.evaluate(() => (window as any).registerCalendar())
  await page.evaluate(() => document.forms[0].prepend((window as any).detached))
  await expect(after).toBeFocused()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole('grid')).toHaveCount(0)
  expect(await state(page)).toMatchObject({ changes: [], requests: [], transports: 0 })
})

test('Formatting locale and week start', async ({ host, page }) => {
  const clock = '2027-01-01T12:00:00Z'
  const props = { selection: { field: 'created', preset: 'week' } }
  const monday = { from: '2026-12-28T00:00:00Z' }
  const sunday = { from: '2026-12-27T00:00:00Z' }
  const preview = (range: typeof monday) => dialog(page).getByText(range.from.slice(0, -1), { exact: false }).first()
  async function checkWeek(range: typeof monday, heading: RegExp) {
    await open(page)
    await expect(radio(page, 'This week')).toBeChecked()
    await expect(preview(range)).toBeVisible()
    await edit(page)
    await expect(page.getByRole('columnheader').first()).toHaveAccessibleName(heading)
    await cancel(page).click()
    await outer(page).click()
    expect((await state(page)).requests.at(-1)).toEqual(range)
  }

  await host.mount({ clock, formatLocale: 'en-IE', props })
  await open(page)
  expect(await preview(monday).isVisible(), 'This week begins on 28 December in Ireland').toBe(true)
  await checkWeek(monday, /^Mo/)
  await open(page)
  await updateLocale(page, { formatLocale: 'en-US' })
  const weekData = await page.evaluate(() => 'getWeekInfo' in Intl.Locale.prototype || 'weekInfo' in Intl.Locale.prototype)
  const us = weekData ? sunday : monday
  expect((await state(page)).requests).toEqual([monday])
  await checkWeek(us, weekData ? /^Su/ : /^Mo/)
  await set(page, { firstDayOfWeek: 1 })
  await checkWeek(monday, /^Mo/)
  expect(await state(page)).toMatchObject({ changes: [], requests: [monday, us, monday] })

  await page.addInitScript(() => {
    for (const property of ['getWeekInfo', 'weekInfo']) Reflect.deleteProperty(Intl.Locale.prototype, property)
  })
  await host.mount({ clock, formatLocale: 'en-US', props })
  await checkWeek(monday, /^Mo/)
  await set(page, { firstDayOfWeek: 7 })
  await checkWeek(sunday, /^Su/)
  expect((await state(page)).requests).toEqual([monday, sunday])
})

test('Exact ranges without Temporal', async ({ host, page }) => {
  const cap = { before: '2027-01-02T11:00:00Z' }
  const day = { from: '2027-01-01T12:00:00.123456Z', ...cap }
  await host.mount({ loader: 'absent', props: {
    anyTime: true, defaultPreset: '7d', fixedBounds: { created: cap }
  } })
  await open(page)
  expect(await radio(page, 'Last 24 hours').isVisible(), 'Offer elapsed windows without civil support').toBe(true)
  await expect(radio(page, 'Last 7 days')).toBeChecked()
  await radio(page, 'Last 24 hours').click()
  await expect(trigger(page)).toContainText('2027-01-02T11:00:00')
  await open(page)
  await radio(page, 'Any time').click()
  const bounds = { from: '2027-01-02T10:00:00.000001Z' }
  const exact = { selection: custom(bounds), resolvedRange: { ...bounds, ...cap } }
  await set(page, exact)
  await open(page)
  await expect(dialog(page).getByText(/2027-01-02T10:00:00\.000001/).first()).toBeVisible()
  for (const box of await dialog(page).getByRole('textbox').all()) await expect(box).not.toBeEditable()
  await apply(page).click()
  const changes = [
    { selection: { field: 'created', preset: '24h' }, resolvedRange: day },
    { selection: { field: 'created', preset: 'any' }, resolvedRange: cap },
    exact
  ]
  expect((await state(page)).changes).toEqual(changes)
  await outer(page).click()
  expect((await state(page)).requests).toEqual([exact.resolvedRange])

  await set(page, { selection: { field: 'created', preset: 'today' }, resolvedRange: undefined })
  await expect(trigger(page)).toHaveAccessibleName(/Today/)
  await expect(picker(page).getByRole('alert').first()).toBeVisible()
  await outer(page).click()
  expect(await valid(page)).toBe(false)
  expect(await state(page)).toMatchObject({ changes, requests: [exact.resolvedRange] })
  await open(page)
  await expect(radio(page, 'Today')).toBeDisabled()
  await expect(radio(page, 'Today')).toBeChecked()
  await expect(page.getByRole('radio', { disabled: false }).first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger(page)).toBeFocused()
  await expect(trigger(page)).toHaveAccessibleName(/Today/)
  await open(page)
  await radio(page, 'Last 24 hours').press('Space')
  expect(await valid(page)).toBe(true)
  expect((await state(page)).changes).toEqual([...changes, changes[0]])
  expect(host.downloads).not.toContain(host.calendar)
  await scan(page)
})

test('Slow clock across time fields', async ({ host, page }) => {
  const clock = '2027-01-02T11:55:00Z'
  const hour = { from: '2027-01-02T10:55:00Z' }
  const before = '2027-01-02T12:05:00Z'
  const fields = [created, updated]
  const props = { fields, fixedBounds: { updated: { before } }, defaultPreset: '1h' }
  for (const loader of [undefined, 'absent'] as const) await test.step(loader ?? 'civil support', async () => {
    await host.mount({ clock, loader, props })
    const samples = (await state(page)).samples
    await open(page)
    expect(await dialog(page).getByText(/Since.*10:55:00/i).first().isVisible(), 'Show the open start').toBe(true)
    expect((await state(page)).samples - samples).toBe(1)
    await expect(dialog(page)).not.toContainText('11:55:00')
    await expect(field(page).locator('option')).toHaveText(['Created', 'Updated'])
    await radio(page, 'Last 24 hours').click()
    await open(page)
    await radio(page, 'Last hour').click()
    await expect(trigger(page)).toContainText(/Since.*10:55:00/i)
    const status = picker(page).getByRole('status')
    await expect(status).toContainText(/Since.*10:55:00/i)
    await expect(status).not.toContainText('11:55:00')
    expect((await state(page)).changes.at(-1)).toEqual({
      selection: { field: 'created', preset: '1h' }, resolvedRange: hour
    })
    await outer(page).click()

    await open(page)
    if (!loader) {
      await edit(page)
      await input(page, 'Start date').fill('unfinished')
    }
    await field(page).selectOption({ label: 'Updated' })
    await open(page)
    await expect(radio(page, 'Last hour')).toBeChecked()
    await expect(dialog(page)).toContainText('10:55:00')
    await expect(dialog(page)).toContainText('12:05:00')
    await radio(page, 'Last 24 hours').click()
    await open(page)
    await radio(page, 'Last hour').click()
    await expect(trigger(page)).toContainText('10:55:00')
    await expect(trigger(page)).toContainText('12:05:00')
    await expect(status).toContainText('10:55:00')
    await expect(status).toContainText('12:05:00')
    expect((await state(page)).changes.at(-1)).toEqual({
      selection: { field: 'updated', preset: '1h' }, resolvedRange: { ...hour, before }
    })
    await outer(page).click()
    expect((await state(page)).requests).toEqual([hour, { ...hour, before }])

    const count = (await state(page)).changes.length
    await set(page, { fixedBounds: { updated: { before: hour.from } } })
    await outer(page).click()
    await expect(picker(page).getByRole('alert').first()).toBeVisible()
    expect((await state(page)).changes).toHaveLength(count)
    expect((await state(page)).requests).toEqual([hour, { ...hour, before }])
    await open(page)
    await field(page).selectOption({ label: 'Created' })
    await open(page)
    await expect(radio(page, 'Last hour')).toBeChecked()
    await expect(dialog(page)).toContainText(/Since.*10:55:00/i)
    expect(await valid(page)).toBe(true)
  })

  await host.mount({ clock, props: { fields } })
  await open(page)
  await radio(page, 'Yesterday').click()
  await open(page)
  await field(page).selectOption({ label: 'Updated' })
  await open(page)
  await radio(page, 'Today').click()
  const changes = (await state(page)).changes
  expect(changes[0]).toEqual({
    selection: { field: 'created', preset: 'yesterday' },
    resolvedRange: { from: '2027-01-01T00:00:00Z', before: '2027-01-02T00:00:00Z' }
  })
  expect(changes.at(-1)).toEqual({
    selection: { field: 'updated', preset: 'today' }, resolvedRange: { from: '2027-01-02T00:00:00Z' }
  })
})
