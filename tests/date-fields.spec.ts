import { calendarURL, scan, timeHost } from './time-host.js'
import { test as base, expect, type Page, type Route } from '@playwright/test'
import { serve } from './hosts.js'

const script = `
const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = assets + 'ui-design/theme.css'
document.head.append(link)
document.documentElement.classList.add('vq-design')
document.body.style.margin = '0'
const main = document.createElement('main')
main.innerHTML = '<form><vertique-date-field></vertique-date-field>' +
  '<fieldset><legend>Appointment</legend><vertique-date-time-field></vertique-date-time-field></fieldset>' +
  '<label>Note <input name="note"></label><button>Submit</button><button type="reset">Reset</button></form>'
document.body.append(main)
const form = main.querySelector('form')
window.submissions = []
window.edits = []
window.calls = 0
window.blocked = []
document.addEventListener('securitypolicyviolation', event => window.blocked.push(event.violatedDirective))
form.addEventListener('submit', event => {
  event.preventDefault()
  window.submissions.push([...new FormData(form)])
})
window.ready = (async () => {
  const [time, range, core, i18n] = await Promise.all([
    import(assets + 'ui-time/index.js'), import(assets + 'ui-time/range.js'),
    import(assets + 'ui-core/index.js'), import(assets + 'ui-i18n/index.js')
  ])
  const locale = i18n.createLocaleContext({
    languages: ['en'], timeZone: 'Europe/Helsinki',
    overrides: { en: { 'time.unavailable': 'Civil date editing needs time support.' } }
  })
  const mode = new URLSearchParams(location.search).get('loader')
  function fallback() {
    window.calls++
    if (mode === 'throw') throw Error('private loader details')
    if (mode === 'reject') return Promise.reject(Error('private loader details'))
    if (mode === 'incompatible') return Promise.resolve({})
    return import('./temporal.js').then(module => module.Temporal)
  }
  const service = await range.createTimeService(mode === 'absent' ? {} : { fallback }).catch(error => {
    window.failure = error.name
    return range.timeFor(locale)
  })
  const context = core.createUiContext({
    locale: service.withLocale(locale), capabilities: [], request: async () => { throw Error('Unexpected request') }
  })
  window.addEventListener('pagehide', () => { context.dispose(); locale.dispose() }, { once: true })
  for (const tag of ['vertique-date-field', 'vertique-date-time-field', 'vertique-calendar']) {
    if (customElements.get(tag)) throw Error('Import registered ' + tag)
  }
  const date = form.querySelector('vertique-date-field')
  const stamp = form.querySelector('vertique-date-time-field')
  function nameFields() {
    date.name = 'day'
    stamp.name = 'at'
  }
  const detached = mode === 'detached'
  if (detached) date.remove()
  const preNamed = detached || mode === 'pre-named' || mode === 'rename-on-upgrade'
  if (preNamed) nameFields()
  time.registerDateField?.()
  time.registerDateField?.()
  if (customElements.get('vertique-date-time-field')) throw Error('Unexpected date-time registration')
  time.registerDateTimeField?.()
  time.registerDateTimeField?.()
  window.registerCalendar = time.registerCalendar
  if (detached) {
    customElements.upgrade(date)
    date.name = 'due'
  }
  if (!preNamed) nameFields()
  for (const field of [date, stamp]) {
    for (const type of ['input', 'change']) {
      field.addEventListener(type, () => window.edits.push([field.name, type, field.value]))
    }
  }
  Object.assign(date, { context, label: 'Due date', help: 'Use year, month and day.',
    required: true, defaultValue: '2027-01-02', value: '2027-01-02' })
  const value = mode ? '2027-01-01T10:30:00.123456Z' : ''
  Object.assign(stamp, { context, label: 'Start time', defaultValue: value, value })
  if (detached) form.prepend(date)
  if (mode === 'rename-on-upgrade') {
    date.name = 'due'
    stamp.name = ''
    const snapshot = () => ({
      names: [date, stamp].map(field => field.getAttribute('name') ?? ''),
      data: [...new FormData(form)]
    })
    window.beforeRender = snapshot()
    await Promise.all([date.updateComplete, stamp.updateComplete])
    window.afterRender = snapshot()
  }
})()
`

interface Fields {
  open(loader?: string): Promise<void>
  calendar: string
  requests: string[]
  redirects: Map<string, string>
}

const test = base.extend<{ fields: Fields }>({
  fields: async ({ page }, use) => {
    const host = await timeHost(page, script, true)
    const { redirects, requests } = host
    try {
      await use({
        calendar: await calendarURL(host.url), requests, redirects,
        async open(loader) {
          await page.goto(host.url + (loader ? '?loader=' + loader : ''))
          await page.evaluate(() => (window as any).ready)
        }
      })
    } finally { host.close() }
  }
})

const day = (page: Page) => page.getByRole('textbox', { name: /Due date/ })
const time = (page: Page) => page.getByRole('textbox', { name: /Start time/ })
const choose = (page: Page, name = 'Due date') => page.getByRole('button', { name: 'Choose date for ' + name })
const reload = (page: Page) => page.getByRole('button', { name: /Reload/i })
const data = (page: Page) => page.evaluate(() => [...new FormData(document.forms[0])])
const valid = (page: Page) => page.evaluate(() => document.forms[0].checkValidity())
const submissions = (page: Page) => page.evaluate(() => (window as any).submissions)
const edits = (page: Page) => page.evaluate(() => (window as any).edits)
const wall = '2027-01-01T12:30:00.123456'
const instant = '2027-01-01T10:30:00.123456Z'
const initial = [['day', '2027-01-02'], ['at', ''], ['note', '']]

test.use({ hasTouch: true, reducedMotion: 'reduce' })

test('Native submission', async ({ fields, page }) => {
  await fields.open()
  expect(await data(page)).toEqual(initial)
  expect(await edits(page)).toEqual([])
  await page.locator('vertique-date-field').evaluate(field => (field as HTMLElement).focus())
  await expect(day(page)).toBeFocused()
  await day(page).fill('2027-01-01')
  await day(page).press('Tab')
  await time(page).fill(wall)
  await time(page).press('Tab')
  await page.getByRole('button', { name: 'Submit' }).click()
  expect(await submissions(page)).toEqual([[['day', '2027-01-01'], ['at', instant], ['note', '']]])
  expect(await edits(page)).toEqual([
    ['day', 'input', '2027-01-01'], ['day', 'change', '2027-01-01'],
    ['at', 'input', instant], ['at', 'change', instant]
  ])
  await scan(page)

  await page.locator('fieldset').evaluate(fieldset => { fieldset.disabled = true })
  await expect(time(page)).toBeDisabled()
  await expect(choose(page, 'Start time')).toBeDisabled()
  expect(await data(page)).toEqual([['day', '2027-01-01'], ['note', '']])
  await page.locator('fieldset').evaluate(fieldset => { fieldset.disabled = false })
  await page.locator('vertique-date-field').evaluate(field => { Object.assign(field, { disabled: true }) })
  await expect(day(page)).toBeDisabled()
  await expect(choose(page)).toBeDisabled()
  await page.getByRole('button', { name: 'Submit' }).click()
  expect((await submissions(page))[1]).toEqual([['at', instant], ['note', '']])
  expect(await edits(page)).toHaveLength(4)
  await scan(page)
})

test('Names set before registration survive upgrade and remain synchronous', async ({ fields, page }) => {
  await fields.open('pre-named')
  const states = await page.evaluate(() => {
    const form = document.forms[0]
    const controls = [...form.querySelectorAll('vertique-date-field, vertique-date-time-field')]
    function snapshot(...names: string[]) {
      names.forEach((name, index) => Object.assign(controls[index], { name }))
      return { names: controls.map(field => field.getAttribute('name') ?? ''), data: [...new FormData(form)] }
    }
    return [snapshot(), snapshot('due', 'start'), snapshot('', '')]
  })
  expect(states).toEqual([
    { names: ['day', 'at'], data: [['day', '2027-01-02'], ['at', instant], ['note', '']] },
    { names: ['due', 'start'], data: [['due', '2027-01-02'], ['start', instant], ['note', '']] },
    { names: ['', ''], data: [['note', '']] }
  ])
  expect(await edits(page)).toEqual([])
})

test('Names changed immediately after upgrade survive the first render', async ({ fields, page }) => {
  await fields.open('rename-on-upgrade')
  const expected = { names: ['due', ''], data: [['due', '2027-01-02'], ['note', '']] }
  expect(await page.evaluate(() => (window as any).beforeRender)).toEqual(expected)
  expect(await page.evaluate(() => (window as any).afterRender)).toEqual(expected)
  expect(await edits(page)).toEqual([])
})

test('Detached upgrade preserves the latest name through connection and reconnection', async ({ fields, page }) => {
  await fields.open('detached')
  const field = page.locator('vertique-date-field')
  for (const reconnect of [false, true]) {
    if (reconnect) await field.evaluate(el => {
      el.remove()
      document.forms[0].prepend(el)
    })
    await expect(day(page)).toBeVisible()
    await expect(field).toHaveAttribute('name', 'due')
    expect(await data(page)).toEqual([['due', '2027-01-02'], ['at', instant], ['note', '']])
  }
})

test('Synchronous form state follows error, disabled and required changes', async ({ fields, page }) => {
  await fields.open()
  expect(await data(page)).toEqual(initial)
  const states = await page.evaluate(() => {
    const form = document.forms[0]
    const day = form.querySelector('vertique-date-field')!
    const stamp = form.querySelector('vertique-date-time-field')!
    function change(field: Element, props: Record<string, unknown>) {
      Object.assign(field, props)
      return { data: [...new FormData(form)], valid: form.checkValidity() }
    }
    return {
      error: change(day, { error: 'Choose a different day.' }),
      cleared: change(day, { error: '' }),
      disabled: change(day, { disabled: true }),
      enabled: change(day, { disabled: false }),
      required: change(stamp, { required: true }),
      optional: change(stamp, { required: false }),
      renamed: change(day, { name: 'appointment' }),
      unnamed: change(day, { name: '' })
    }
  })
  const restored = { data: initial, valid: true }
  expect(states).toEqual({
    error: { data: [['at', ''], ['note', '']], valid: false },
    cleared: restored,
    disabled: { data: [['at', ''], ['note', '']], valid: true },
    enabled: restored,
    required: { data: [['day', '2027-01-02'], ['note', '']], valid: false },
    optional: restored,
    renamed: { data: [['appointment', '2027-01-02'], ['at', ''], ['note', '']], valid: true },
    unnamed: { data: [['at', ''], ['note', '']], valid: true }
  })
  expect(await edits(page)).toEqual([])
})

test('Invalid and reset', async ({ fields, page }) => {
  await fields.open()
  const field = page.locator('vertique-date-field')
  const reset = page.getByRole('button', { name: 'Reset' })
  await field.evaluate(el => { Object.assign(el, { value: '2027-01-15' }) })
  await reset.click()
  await expect(field).toHaveJSProperty('value', '2027-01-02')
  expect(await edits(page)).toEqual([])
  await expect(day(page)).toHaveAccessibleDescription(/Use year, month and day\./)
  await day(page).fill('2027-02-30')
  await page.getByRole('button', { name: 'Submit' }).click()
  expect(await submissions(page)).toEqual([])
  expect(await valid(page)).toBe(false)
  expect(await data(page)).toEqual([['at', ''], ['note', '']])
  await expect(day(page)).toHaveValue('2027-02-30')
  await expect(day(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(day(page)).toHaveAccessibleDescription(/Use year, month and day\. .+|.+ Use year, month and day\./)
  expect((await edits(page)).map((edit: string[]) => edit[1])).toEqual(['input'])
  await scan(page)
  await reset.click()
  await expect(day(page)).toHaveValue('2027-01-02')
  await expect(day(page)).not.toHaveAttribute('aria-invalid', 'true')
  expect(await valid(page)).toBe(true)
  expect(await data(page)).toEqual(initial)

  await day(page).fill('')
  expect(await valid(page)).toBe(false)
  expect(await data(page)).toEqual([['at', ''], ['note', '']])
  await reset.click()
  await field.evaluate(el => { Object.assign(el, { error: 'Choose a different <day>.' }) })
  await expect(day(page)).toHaveAccessibleDescription(/Choose a different <day>\./)
  expect(await valid(page)).toBe(false)
  expect(await data(page)).toEqual([['at', ''], ['note', '']])
  await field.evaluate(el => { Object.assign(el, { error: '' }) })
  await time(page).fill(wall)
  expect(await data(page)).toContainEqual(['at', instant])
  await time(page).fill(wall + '7')
  await expect(time(page)).toHaveValue(wall + '7')
  expect(await valid(page)).toBe(false)
  expect(await data(page)).toEqual([['day', '2027-01-02'], ['note', '']])
  await reset.click()
  await expect(time(page)).toHaveValue('')
  expect(await data(page)).toEqual(initial)
  expect(await valid(page)).toBe(true)
})

test('Delayed calendar', async ({ fields, page }) => {
  let pending: Route | undefined
  await page.route(fields.calendar, route => { pending = route }, { times: 1 })
  await fields.open()
  await expect(choose(page)).toBeVisible()
  expect(fields.requests).not.toContain(fields.calendar)
  await choose(page).press('Enter')
  await expect.poll(() => !!pending).toBe(true)
  await day(page).fill('2027-01-03')
  await pending!.abort()
  await expect(reload(page)).toBeVisible()
  await expect(day(page)).toHaveValue('2027-01-03')
  await day(page).fill('2027-01-04')
  expect(await data(page)).toContainEqual(['day', '2027-01-04'])
  expect(fields.requests.filter(url => url === fields.calendar)).toHaveLength(1)
  await scan(page)

  await Promise.all([page.waitForEvent('load'), reload(page).click()])
  await page.evaluate(() => (window as any).ready)
  await choose(page).press('Enter')
  await expect(page.getByRole('grid')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('grid')).toBeHidden()
  await expect(choose(page)).toBeFocused()
  await choose(page).tap()
  await page.locator('[data-day="2027-01-05"]').tap()
  await expect(choose(page)).toBeFocused()
  await expect(day(page)).toHaveValue('2027-01-05')
  expect(await data(page)).toContainEqual(['day', '2027-01-05'])
  await time(page).fill(wall)
  await choose(page, 'Start time').press('Enter')
  await expect(page.locator('[data-day="2027-01-01"]')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(choose(page, 'Start time')).toBeFocused()
  expect(await data(page)).toContainEqual(['at', '2027-01-02T10:30:00.123456Z'])
  expect(fields.requests.filter(url => url === fields.calendar)).toHaveLength(2)
})

test('Calendar import failures', async ({ fields, page }) => {
  test.setTimeout(90000)
  const foreign = await serve({ files: () => undefined })
  try {
    const faults = ['connectionrefused', 'namenotresolved', 'timedout', 'connectionreset',
      'empty', 'truncated', 'malformed', '500', '502', '503', '429', '401', '403', '404', 'redirect']
    for (const fault of faults) await test.step(fault, async () => {
      fields.requests.length = 0
      if (fault === 'redirect') {
        // WebKit requires a real HTTP redirect to exercise the page's script policy.
        fields.redirects.set(new URL(fields.calendar).pathname, foreign.url + 'calendar.js')
      } else await page.route(fields.calendar, route => {
        if (Number(fault)) return route.fulfill({
          status: Number(fault), headers: fault === '503' ? { 'Retry-After': '1' } : {},
          contentType: 'text/javascript', body: 'private server details'
        })
        const modules: Record<string, string> = { empty: '', truncated: 'export function register() {', malformed: 'export ???' }
        if (fault in modules) return route.fulfill({ contentType: 'text/javascript', body: modules[fault] })
        return route.abort(fault)
      }, { times: 1 })
      await fields.open()
      await expect(choose(page, 'Start time')).toBeVisible()
      await time(page).fill(wall)
      expect(fields.requests).not.toContain(fields.calendar)
      await choose(page, 'Start time').click()
      await expect(reload(page)).toBeVisible()
      await expect(page.getByRole('grid')).toHaveCount(0)
      await expect(page.getByText(/private server details|chunk-.*\.js/)).toHaveCount(0)
      expect(await data(page)).toContainEqual(['at', instant])
      await time(page).fill('2027-01-03T08:00')
      expect(await data(page)).toContainEqual(['at', '2027-01-03T06:00:00Z'])
      expect(await valid(page)).toBe(true)
      if (fault === 'redirect') {
        await expect.poll(() => page.evaluate(() => (window as any).blocked)).toContainEqual(expect.stringMatching(/^script-src/))
        expect(foreign.log).toEqual([])
      }
      expect(fields.requests.filter(url => url === fields.calendar)).toHaveLength(1)
    })
  } finally {
    fields.redirects.clear()
    foreign.close()
  }

  await test.step('disconnect before the calendar arrives', async () => {
    let pending: Route | undefined
    await page.route(fields.calendar, route => { pending = route }, { times: 1 })
    await fields.open()
    await choose(page).click()
    await expect.poll(() => !!pending).toBe(true)
    await page.evaluate(() => {
      const field = document.querySelector('vertique-date-field')!
      ;(window as any).detached = field
      field.remove()
    })
    await page.getByRole('textbox', { name: 'Note' }).focus()
    await pending!.continue()
    await page.evaluate(() => (window as any).registerCalendar())
    await page.evaluate(() => document.forms[0].prepend((window as any).detached))
    await expect(page.getByRole('textbox', { name: 'Note' })).toBeFocused()
    await expect(page.getByRole('grid')).toHaveCount(0)
    expect(await data(page)).toEqual(initial)
    expect(await edits(page)).toEqual([])
  })
})

test('Unavailable time service', async ({ fields, page }) => {
  for (const loader of ['absent', 'throw', 'reject', 'incompatible']) await test.step(loader, async () => {
    await fields.open(loader)
    expect(await page.evaluate(() => (window as any).failure)).toBe('TimeConfigurationError')
    expect(await valid(page)).toBe(false)
    for (const tag of ['vertique-date-field', 'vertique-date-time-field']) {
      const field = page.locator(tag)
      await expect(page.locator(tag + ':invalid')).toHaveCount(1)
      await expect(field.getByText('Civil date editing needs time support.')).toBeVisible()
      await expect(field.getByRole('button', { name: /Choose date/ })).toBeDisabled()
    }
    await expect(page.getByText(/private loader details/)).toHaveCount(0)
    await page.getByRole('textbox', { name: 'Note' }).fill('keep')
    await page.getByRole('button', { name: 'Submit' }).click()
    expect(await submissions(page)).toEqual([])
    expect(await data(page)).toEqual([['note', 'keep']])
    await page.locator('vertique-date-field, vertique-date-time-field').evaluateAll(elements => {
      for (const element of elements) Object.assign(element, { disabled: true })
    })
    expect(await valid(page)).toBe(true)
    await page.getByRole('button', { name: 'Submit' }).click()
    expect(await submissions(page)).toEqual([[['note', 'keep']]])
    expect(await page.evaluate(() => (window as any).calls)).toBe(loader === 'absent' ? 0 : 1)
    expect(fields.requests).not.toContain(fields.calendar)
  })
})
