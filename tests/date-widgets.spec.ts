import { AxeBuilder } from '@axe-core/playwright'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { classpathHost, prefix, rowsHostScript } from './hosts.js'

const script = `
const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = assets + 'ui-design/theme.css'
document.head.append(link)
document.documentElement.classList.add('vq-design')
const main = document.createElement('main')
document.body.append(main)
const [forms, core, i18n, range] = await Promise.all([
  import(assets + 'ui-forms/index.js'), import(assets + 'ui-core/index.js'),
  import(assets + 'ui-i18n/index.js'), import(assets + 'ui-time/range.js')
])
if (customElements.get('vertique-form') || customElements.get('vertique-calendar')) throw Error('Import registered elements')
forms.registerForm()
const fields = forms.createFieldRegistry()
fields.register('custom', {
  types: ['string'],
  mount(container, state, emit) {
    const input = document.createElement('input')
    input.id = state.ids.input
    input.dataset.custom = ''
    input.value = state.value ?? ''
    input.setAttribute('aria-describedby', state.ids.description + ' ' + state.ids.error)
    input.oninput = () => forms.isDate(input.value) ? emit(input.value) : emit(undefined, true)
    const update = next => {
      input.readOnly = next.display
      input.disabled = next.disabled && !next.display
      input.setAttribute('aria-invalid', String(next.invalid))
    }
    update(state)
    container.append(input)
    return { update, focus: () => input.focus(), dispose: () => input.remove() }
  }
})
fields.register('broken', {
  types: ['string'],
  mount(container) {
    container.textContent = 'Private widget details'
    throw Error('Private widget details')
  }
})
fields.register('numeric', { types: ['number'], mount() { throw Error('Incompatible type') } })
window.hosts = {}
window.mount = async ({ id, loader, timeZone, properties, required, values, fieldModes, hints }) => {
  const locale = i18n.createLocaleContext({
    languages: ['en'], timeZone,
    overrides: loader === 'reject' ? { en: { 'forms.time.unavailable': 'Calendar support is limited.' } } : {}
  })
  const host = window.hosts[id] = { calls: 0, dirty: [], locale }
  function fallback() {
    host.calls++
    if (loader === 'throw') throw Error('Private loader details')
    if (loader === 'reject') return Promise.reject(Error('Private loader details'))
    if (loader === 'incompatible') return Promise.resolve({})
    return import('./temporal.js?' + id).then(module => module.Temporal)
  }
  const service = await range.createTimeService(loader === 'absent' ? {} : { fallback }).catch(error => {
    host.failure = error.name
    return range.timeFor(locale)
  })
  const context = core.createUiContext({
    capabilities: [], locale: service.withLocale(locale),
    request: async () => { throw Error('Unexpected request') }
  })
  const form = document.createElement('vertique-form')
  form.addEventListener('vertique-form-dirty', event => host.dirty.push(event.detail.dirty))
  Object.assign(form, { id, context, fields, schema: { type: 'object', properties, required }, values, fieldModes, hints })
  main.append(form)
  window.addEventListener('pagehide', () => { form.remove(); context.dispose(); locale.dispose() }, { once: true })
}
`

// Bundle the host's provider separately from the packs and serve it under the same CSP.
async function provider() {
  const { build } = await import('vite')
  const entry = fileURLToPath(import.meta.resolve('temporal-polyfill/implementation'))
  const result = await build({
    configFile: false, logLevel: 'silent', build: { write: false, lib: { entry, formats: ['es'] } }
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!bundle || !('output' in bundle)) throw Error('Expected the Temporal module')
  return bundle.output[0].code
}

const test = base.extend<{ open: () => Promise<void> }>({
  open: async ({ page }, use) => {
    const host = await classpathHost(rowsHostScript(prefix.slice(0, -1)))
    try {
      const errors: string[] = []
      let bundle: Promise<string> | undefined
      page.on('pageerror', error => errors.push(error.message))
      await page.addInitScript(() => Object.defineProperty(globalThis, 'Temporal', { value: undefined }))
      await page.route(host.url + 'host.js', route => route.fulfill({ contentType: 'text/javascript', body: script }))
      await page.route(url => url.pathname === prefix + 'temporal.js', async route => {
        await route.fulfill({ contentType: 'text/javascript', body: await (bundle ??= provider()) })
      })
      await use(async () => {
        await page.goto(host.url)
        await page.waitForFunction(() => typeof (window as any).mount === 'function')
      })
      expect(errors).toEqual([])
    } finally { host.close() }
  }
})

const date = (title: string) => ({ type: 'string', format: 'date', title })
const stamp = (title: string) => ({ type: 'string', format: 'date-time', title })
const properties = {
  day: date('Due date'),
  at: { ...stamp('Start time'), description: 'When the shift starts.' }
}
const values = { day: '2027-01-02', at: '2027-01-01T12:30:00.123456+02:00' }

async function mount(page: Page, options: {
  id?: string
  timeZone?: string
  loader?: string
  properties?: Record<string, unknown>
  required?: string[]
  values?: Record<string, unknown>
  fieldModes?: Record<string, string>
  hints?: Record<string, unknown>
} = {}) {
  const id = options.id ?? 'shift'
  const schema = options.properties ?? properties
  await page.evaluate(config => (window as any).mount(config), {
    id, timeZone: 'Europe/Helsinki', properties: schema, required: Object.keys(schema), values, ...options
  })
  const form = page.locator('#' + id)
  await expect(form.locator('input, select').first()).toBeVisible()
  return form
}

const choose = (form: Locator, label: string) => form.getByRole('button', { name: 'Choose date for ' + label, exact: true })
const input = (form: Locator, name: string) => form.getByRole('textbox', { name, exact: true })
const validate = (form: Locator) => form.evaluate(el => (el as any).validate())
const changeZone = (form: Locator) => form.evaluate(el => (window as any).hosts[el.id].locale.update({ timeZone: 'UTC' }))
const historyOf = (form: Locator) => form.evaluate(el => {
  const { calls, failure, dirty } = (window as any).hosts[el.id]
  return { calls, failure, dirty }
})

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([])
}

test.use({ hasTouch: true, reducedMotion: 'reduce' })

test('Default resolution', async ({ open, page }) => {
  await open()
  const supplied = {
    ...values, override: '2027-01-01', choice: '2027-01-03', broken: '2027-01-04', other: '2027-01-05',
    shown: '2027-01-01T12:30:00+02:00', hidden: '2027-01-07', nanos: '2027-01-01T10:30:00.123456789Z',
    leap: '2016-12-31T23:59:60Z'
  }
  const form = await mount(page, {
    properties: {
      ...properties, override: date('Special date'), choice: { ...date('Holiday'), enum: ['2027-01-03', '2027-01-04'] },
      broken: date('Backup'), other: date('Other date'), shown: stamp('Assigned time'), hidden: date('Hidden date'),
      excluded: date('Omitted date'), nanos: stamp('Precise time'), leap: stamp('Leap second')
    },
    values: { ...supplied, excluded: '2027-01-08' },
    fieldModes: { '/shown': 'readonly', '/hidden': 'hidden', '/excluded': 'excluded' },
    hints: { '/override': { widget: 'custom' }, '/broken': { widget: 'broken' }, '/other': { widget: 'numeric' } }
  })
  await expect(choose(form, 'Due date')).toBeVisible()
  await expect(choose(form, 'Start time')).toBeVisible()
  await expect(choose(form, 'Other date')).toBeVisible()
  await expect(form.getByRole('button', { name: /Choose date/ })).toHaveCount(3)
  await expect(input(form, 'Start time')).toHaveValue('2027-01-01T12:30:00.123456')
  await expect(input(form, 'Special date')).toHaveAttribute('data-custom', '')
  await expect(form.getByRole('combobox', { name: 'Holiday' })).toHaveValue('0')
  await expect(form.getByText('Private widget details')).toHaveCount(0)
  await expect(form.getByLabel('Backup')).toHaveAttribute('type', 'date')
  await expect(form.getByText(/Hidden date|Omitted date|2027-01-07|2027-01-08/)).toHaveCount(0)
  await expect(input(form, 'Assigned time')).not.toBeEditable()
  await expect(input(form, 'Assigned time')).toHaveValue(/12:30/)
  await expect(input(form, 'Precise time')).toHaveValue(supplied.nanos)
  await expect(input(form, 'Leap second')).toHaveValue(supplied.leap)
  await expect(input(form, 'Precise time')).toHaveAccessibleDescription(/zone/i)
  await changeZone(form)
  await expect(input(form, 'Assigned time')).toHaveValue(/10:30/)
  await expect(input(form, 'Start time')).toHaveValue('2027-01-01T10:30:00.123456')
  await expect(input(form, 'Due date')).toHaveValue(values.day)
  expect(await validate(form)).toEqual({ valid: true, value: supplied })
  expect((await historyOf(form)).dirty).toEqual([])

  await input(form, 'Special date').fill('2027-02-02')
  await form.getByRole('combobox', { name: 'Holiday' }).selectOption({ label: '2027-01-04' })
  await form.getByLabel('Backup').fill('2027-03-03')
  expect(await validate(form)).toEqual({
    valid: true, value: { ...supplied, override: '2027-02-02', choice: '2027-01-04', broken: '2027-03-03' }
  })
  await form.evaluate(el => { Object.assign(el, { disabled: true }) })
  await expect(input(form, 'Due date')).toBeDisabled()
  await expect(choose(form, 'Start time')).toBeDisabled()

  await form.evaluate(el => { Object.assign(el, { disabled: false, values: { ...(el as any).values, day: 7 } }) })
  await expect(form.getByText('This existing value cannot be edited exactly here.')).toBeVisible()
  await expect(choose(form, 'Due date')).toHaveCount(0)
  expect(await validate(form)).toEqual({ valid: false })

  await form.evaluate(el => {
    Object.assign(el, { renderer: { mount(container: HTMLElement) {
      container.textContent = 'Host shift editor'
      return { render() {}, dispose() {} }
    } } })
  })
  await expect(form.getByText('Host shift editor')).toBeVisible()
  await expect(form.getByRole('button', { name: /Choose date/ })).toHaveCount(0)
})

test('Reversible draft', async ({ open, page }) => {
  await open()
  // A widget can recover from invalid text without changing its last canonical value.
  const custom = await mount(page, { id: 'custom', hints: { '/day': { widget: 'custom' } } })
  const hinted = input(custom, 'Due date')
  await hinted.fill('2027-01-')
  expect(await validate(custom)).toEqual({ valid: false })
  await expect(hinted).toHaveAttribute('aria-invalid', 'true')
  await hinted.fill(values.day)
  await expect(hinted).not.toHaveAttribute('aria-invalid', 'true')
  expect((await historyOf(custom)).dirty).toEqual([true, false])
  expect(await validate(custom)).toEqual({ valid: true, value: values })

  const form = await mount(page, {
    properties: { ...properties, end: { ...date('Last day'), type: ['string', 'null'] } },
    required: ['day', 'at'], values: { ...values, end: '2027-01-04' }
  })
  const day = input(form, 'Due date')
  await day.fill('2027-01-')
  await expect(form).toHaveJSProperty('dirty', true)
  await changeZone(form)
  await expect(input(form, 'Start time')).toHaveValue('2027-01-01T10:30:00.123456')
  await expect(day).toHaveValue('2027-01-')
  expect(await validate(form)).toEqual({ valid: false })
  await expect(day).toHaveValue('2027-01-')
  await expect(day).toHaveAccessibleDescription(/Enter a date as year-month-day/)
  await expect(day).toBeFocused()
  await day.fill(values.day)
  await expect(day).not.toHaveAttribute('aria-invalid', 'true')
  await expect(form).toHaveJSProperty('dirty', false)
  expect((await historyOf(form)).dirty).toEqual([true, false])
  expect(await validate(form)).toEqual({ valid: true, value: { ...values, end: '2027-01-04' } })

  await input(form, 'Last day').fill('')
  const mode = form.getByRole('combobox', { name: /Last day/ })
  await expect(mode).toHaveValue('absent')
  expect(await validate(form)).toEqual({ valid: true, value: values })
  await mode.selectOption('null')
  expect(await validate(form)).toEqual({ valid: true, value: { ...values, end: null } })
  await day.fill('2027-02-30')
  expect(await validate(form)).toEqual({ valid: false })
  await form.evaluate(el => (el as any).reset())
  await expect(day).toHaveValue(values.day)
  await expect(day).not.toHaveAttribute('aria-invalid', 'true')
  await expect(input(form, 'Last day')).toHaveValue('2027-01-04')
  await expect(form).toHaveJSProperty('dirty', false)
  await day.fill('2027-02-')
  await form.evaluate(el => { Object.assign(el, { identity: 'another-shift' }) })
  await expect(day).toHaveValue(values.day)
  expect(await validate(form)).toEqual({ valid: true, value: { ...values, end: '2027-01-04' } })
})

test('Field associations', async ({ open, page }) => {
  await open()
  const form = await mount(page)
  const button = choose(form, 'Start time')
  const at = input(form, 'Start time')
  await expect(button).toBeVisible()
  await expect(at).toHaveAccessibleDescription(/When the shift starts\./)
  await expect(at).not.toHaveAccessibleDescription(/with a zone/i)
  await at.fill('2027-01-01T12:')
  expect(await validate(form)).toEqual({ valid: false })
  await expect(at).toBeFocused()
  await expect(at).toHaveAttribute('aria-invalid', 'true')
  const link = form.getByRole('link', { name: /Start time/ })
  await expect(link).toBeVisible()
  await button.press('Enter')
  await expect(form.getByRole('grid')).toBeVisible()
  await scan(page)
  await page.keyboard.press('Escape')
  await expect(form.getByRole('grid')).toBeHidden()
  await expect(button).toBeFocused()
  await link.press('Enter')
  await expect(at).toBeFocused()
  await expect(at).toHaveValue('2027-01-01T12:')
  await expect(at).toHaveAccessibleDescription(/When the shift starts\./)
  const error = form.locator('.field-error:visible')
  await expect(error).toContainText(/date|time/i)
  const errorText = (await error.innerText()).trim()
  expect(await at.evaluate(node => {
    const root = node.getRootNode() as ShadowRoot
    return (node.getAttribute('aria-describedby') ?? '').split(/\s+/).map(id => root.getElementById(id)?.textContent?.trim())
  })).toContain(errorText)
  await scan(page)
  await at.fill('2027-01-01T12:31:00.123456')
  await expect(link).toHaveCount(0)
  await expect(at).not.toHaveAttribute('aria-invalid', 'true')
  await choose(form, 'Due date').tap()
  await form.locator('[data-day="2027-01-03"]').tap()
  await expect(choose(form, 'Due date')).toBeFocused()
  expect(await validate(form)).toEqual({ valid: true, value: {
    day: '2027-01-03', at: '2027-01-01T10:31:00.123456Z'
  } })
})

test('Host fallback', async ({ open, page }) => {
  await open()
  const first = await mount(page, { id: 'first', timeZone: 'America/New_York' })
  const second = await mount(page, { id: 'second', timeZone: 'America/New_York' })
  for (const form of [first, second]) {
    const at = input(form, 'Start time')
    await expect(choose(form, 'Start time')).toBeVisible()
    await at.fill('2026-03-08T02:30')
    await at.press('Tab')
    await expect(at).toHaveValue('2026-03-08T03:30:00')
    expect(await validate(form)).toEqual({ valid: true, value: { day: values.day, at: '2026-03-08T07:30:00Z' } })
    for (const [label, selected] of [['Start time', '2026-03-08'], ['Due date', values.day]]) {
      const button = choose(form, label)
      await button.press('Enter')
      await expect(form.getByRole('grid')).toBeVisible()
      await expect(form.locator('[data-day="' + selected + '"]')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(button).toBeFocused()
    }
  }
  await changeZone(first)
  await expect(input(first, 'Start time')).toHaveValue('2026-03-08T07:30:00')
  await expect(input(second, 'Start time')).toHaveValue('2026-03-08T03:30:00')
  for (const form of [first, second]) {
    expect(await validate(form)).toEqual({ valid: true, value: { day: values.day, at: '2026-03-08T07:30:00Z' } })
    expect((await historyOf(form)).calls).toBe(1)
  }
  expect(await page.evaluate(() => Reflect.get(globalThis, 'Temporal'))).toBeUndefined()
})

test('Unavailable time service', async ({ open, page }) => {
  for (const loader of ['absent', 'throw', 'reject', 'incompatible']) await test.step(loader, async () => {
    await open()
    const original = { ...values, note: 'First', choice: '2027-02-01', override: '2027-01-05' }
    const form = await mount(page, {
      loader, values: original,
      properties: {
        ...properties, at: { ...properties.at, maxLength: 32 }, note: { type: 'string', title: 'Note' },
        choice: { ...date('Holiday'), enum: ['2027-02-01', '2027-02-02'] }, override: date('Special date')
      },
      hints: { '/override': { widget: 'custom' } }
    })
    expect((await historyOf(form)).failure).toBe('TimeConfigurationError')
    const day = form.getByLabel('Due date')
    const at = input(form, 'Start time')
    await expect(day).toHaveAttribute('type', 'date')
    await expect(at).toHaveValue(values.at)
    const notice = loader === 'reject' ? 'Calendar support is limited.' : 'Calendar editing is unavailable in this browser.'
    await expect(form.getByText(notice).first()).toBeVisible()
    await expect(form.getByText(/Private loader details/)).toHaveCount(0)
    await expect(form.getByRole('button', { name: /Choose date/ })).toHaveCount(0)
    await expect(at).toHaveAccessibleDescription(/zone/i)
    await expect(input(form, 'Special date')).toHaveAttribute('data-custom', '')
    await expect(form.getByRole('combobox', { name: 'Holiday' })).toBeVisible()
    expect(await validate(form)).toEqual({ valid: true, value: original })
    await day.fill('2027-01-03')
    await input(form, 'Note').fill('Revised')
    await at.fill('2027-01-01T12:30:00')
    expect(await validate(form)).toEqual({ valid: false })
    await expect(at).toHaveValue('2027-01-01T12:30:00')
    await expect(at).toHaveAttribute('aria-invalid', 'true')
    await expect(at).toBeFocused()
    await at.fill('2027-01-01T12:30:00.123456789+02:00')
    expect(await validate(form)).toEqual({ valid: false })
    await expect(at).toHaveAccessibleDescription(/at most 32 characters/i)
    const exact = '2027-01-01T12:30:00.123456789Z'
    await at.fill(exact)
    expect(await validate(form)).toEqual({
      valid: true, value: { ...original, day: '2027-01-03', at: exact, note: 'Revised' }
    })
    expect((await historyOf(form)).calls).toBe(loader === 'absent' ? 0 : 1)
    if (loader === 'absent') await scan(page)
  })
})
