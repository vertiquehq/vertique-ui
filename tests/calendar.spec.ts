import { AxeBuilder } from '@axe-core/playwright'
import { test as base, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { classpathHost, prefix, rowsHostScript } from './hosts.js'

const script = `
const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = assets + 'ui-design/theme.css'
document.head.append(link)
document.documentElement.classList.add('vq-design')
document.body.style.margin = '0'
const main = document.createElement('main')
document.body.append(main)
window.changes = []
for (const type of ['vertique-range-start', 'vertique-range-change', 'vertique-date-change']) {
  document.addEventListener(type, event => {
    if (!event.bubbles || !event.composed || event.cancelable) throw Error('Invalid event flags: ' + type)
    window.changes.push([event.type, event.detail])
  })
}
window.mount = async options => {
  const [time, range, i18n] = await Promise.all([
    import(assets + 'ui-time/index.js'), import(assets + 'ui-time/range.js'), import(assets + 'ui-i18n/index.js')
  ])
  if (customElements.get('vertique-calendar')) throw Error('Import registered the calendar')
  const service = await range.createTimeService({
    fallback: async () => (await import('./temporal.js')).Temporal
  })
  const locale = i18n.createLocaleContext({ languages: ['en'], formatLocale: 'en-US', timeZone: 'Europe/Helsinki' })
  window.addEventListener('pagehide', () => locale.dispose(), { once: true })
  await time.registerCalendar?.()
  await time.registerCalendar?.()
  const calendar = document.createElement('vertique-calendar')
  const { disallowed, width, ...props } = options
  main.style.width = width + 'px'
  Object.assign(calendar, props, {
    context: { locale: service.withLocale(locale) },
    isDateDisallowed: day => day === disallowed
  })
  main.append(calendar)
}
`

interface Options {
  width: number
  mode?: 'range'
  today: string
  value?: { start: string; end: string }
  min?: string
  max?: string
  disallowed?: string
  firstDayOfWeek?: number
}

const test = base.extend<{ mount: (options: Options) => Promise<void> }>({
  mount: async ({ page }, use) => {
    // Keep the shared file identical to the classpath suite's bootstrap. Serve this page's script in isolation.
    const host = await classpathHost(rowsHostScript(prefix.slice(0, -1)))
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    try {
      await page.route(host.url + 'host.js', route => route.fulfill({ contentType: 'text/javascript', body: script }))
      await page.route(host.url + 'temporal.js', async route => {
        const { build } = await import('vite')
        const entry = fileURLToPath(import.meta.resolve('temporal-polyfill/implementation'))
        const result = await build({
          configFile: false, logLevel: 'silent', build: { write: false, lib: { entry, formats: ['es'] } }
        })
        const bundle = Array.isArray(result) ? result[0] : result
        if (!bundle || !('output' in bundle)) throw Error('Expected the Temporal module')
        await route.fulfill({ contentType: 'text/javascript', body: bundle.output[0].code })
      })
      await use(async options => {
        await page.goto(host.url)
        await page.evaluate(props => (window as any).mount(props), options)
      })
      expect(errors).toEqual([])
    } finally { host.close() }
  }
})

const day = (page: Page, date: string) => page.getByRole('gridcell').and(page.locator(`[data-day="${date}"]`))
const changes = (page: Page) => page.evaluate(() => (window as any).changes)
const focusCalendar = (page: Page) => page.locator('vertique-calendar').evaluate(element => (element as HTMLElement).focus())
const start = (date: string) => ['vertique-range-start', { start: date }]
const range = (start: string, end: string) => ['vertique-range-change', { start, end }]

async function focused(page: Page, date: string) {
  const cell = day(page, date)
  await expect(cell).toBeFocused()
  await expect(cell).toHaveAttribute('tabindex', '0')
  await expect(page.getByRole('gridcell').and(page.locator('[tabindex="0"]'))).toHaveCount(1)
  await expect(cell).toBeInViewport({ ratio: 1 })
}

async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([])
}

const jan = '2027-01-31'
const blocked = '2027-02-01'
const feb = '2027-02-02'

for (const width of [320, 760]) {
  test.describe(`${width}px`, () => {
    test.use({ hasTouch: true, colorScheme: width === 320 ? 'light' : 'dark', reducedMotion: 'reduce' })

    test('Narrow and wide', async ({ mount, page }) => {
      const options = { width, mode: 'range', today: '2026-12-31', disallowed: blocked } as const
      await mount(options)
      await focusCalendar(page)
      for (const key of ['PageDown', 'Enter', 'ArrowRight', 'Enter', 'ArrowRight', 'Space']) {
        await page.keyboard.press(key)
      }
      expect(await changes(page)).toEqual([start(jan), range(jan, feb)])

      // Start again using only taps, this time choosing the later endpoint first.
      await mount(options)
      const grids = page.getByRole('grid')
      const next = page.getByRole('button', { name: 'Next month' })
      const previous = page.getByRole('button', { name: 'Previous month' })
      await expect(grids).toHaveCount(width === 320 ? 1 : 2)
      await expect(grids.first()).toHaveAccessibleName('December 2026')
      await next.tap()
      await expect(grids.first()).toHaveAccessibleName('January 2027')
      if (width === 320) await next.tap()
      await expect(grids.last()).toHaveAccessibleName('February 2027')
      await expect(day(page, blocked)).toHaveAttribute('aria-disabled', 'true')
      await day(page, feb).tap()
      expect(await changes(page)).toEqual([start(feb)])
      if (width === 320) await previous.tap()
      await day(page, jan).tap()
      expect(await changes(page)).toEqual([start(feb), range(jan, feb)])
      await day(page, jan).tap()
      await day(page, jan).tap()
      expect(await changes(page)).toEqual([start(feb), range(jan, feb), start(jan), range(jan, jan)])
      expect(await page.getByRole('main').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
      const targets = page.locator('button, [role="gridcell"][data-day]')
      expect(await targets.evaluateAll(elements => elements.every(element => {
        const { width, height } = element.getBoundingClientRect()
        return width >= 24 && height >= 24
      }))).toBe(true)
      await scan(page)
    })
  })
}

test('Single date and limits', async ({ mount, page }) => {
  await mount({ width: 760, today: '2027-01-01', min: '2027-01-02', max: jan, disallowed: '2027-01-06', firstDayOfWeek: 1 })
  await focusCalendar(page)
  await page.keyboard.press('Enter')
  for (let n = 0; n < 5; n++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Space')
  for (let n = 0; n < 3; n++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  expect(await changes(page)).toEqual([['vertique-date-change', { value: jan }]])
  await expect(page.getByRole('grid')).toHaveCount(1)
  await expect(day(page, '2027-01-02')).toBeEnabled()
  await expect(day(page, '2027-01-06')).toHaveAttribute('aria-disabled', 'true')
  await day(page, '2027-01-06').click({ force: true })
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(day(page, feb)).toHaveAttribute('aria-disabled', 'true')
  await day(page, feb).click({ force: true })
  await page.locator('vertique-calendar').evaluate(el => { Object.assign(el, { min: undefined, max: undefined }) })
  await day(page, feb).click()
  expect(await changes(page)).toEqual([
    ['vertique-date-change', { value: jan }], ['vertique-date-change', { value: feb }]
  ])
  await scan(page)
})

test('Calendar navigation', async ({ mount, page }) => {
  await mount({
    width: 760, mode: 'range', today: '2027-01-15', value: { start: jan, end: feb },
    disallowed: blocked, firstDayOfWeek: 1
  })
  const grids = page.getByRole('grid')
  const live = page.locator('[aria-live="polite"], [role="status"]')
  const move = async (key: string, date: string) => {
    await page.keyboard.press(key)
    await focused(page, date)
  }
  await focusCalendar(page)
  await move('ArrowRight', blocked)
  await expect(day(page, blocked)).toHaveAttribute('aria-disabled', 'true')
  await expect(day(page, blocked)).toHaveAccessibleName(/Monday, February 1, 2027/)
  await page.keyboard.press('Enter')
  expect(await changes(page)).toEqual([])
  await move('ArrowLeft', jan)
  await expect(grids).toHaveCount(2)
  for (const grid of await grids.all()) {
    await expect(grid).toHaveAttribute('aria-multiselectable', 'true')
    await expect(grid.getByRole('columnheader')).toHaveCount(7)
    await expect(grid.getByRole('columnheader').first()).toHaveAccessibleName(/^Mo/)
  }
  await expect(day(page, '2027-01-15')).toHaveAttribute('aria-current', 'date')
  await expect(day(page, jan)).toHaveAttribute('aria-selected', 'true')
  await expect(day(page, jan)).toHaveAccessibleName(/Sunday, January 31, 2027/)
  await expect(day(page, jan)).toHaveAccessibleName(/start/i)
  await expect(day(page, feb)).toHaveAttribute('aria-selected', 'true')
  await expect(day(page, feb)).toHaveAccessibleName(/end/i)
  await move('Home', '2027-01-25')
  await move('End', jan)
  await move('ArrowDown', '2027-02-07')
  await move('ArrowUp', jan)
  await move('PageDown', '2027-02-28')
  await move('PageDown', '2027-03-28')
  await expect(live.filter({ hasText: /March 2027/ }).first()).toBeAttached()
  await move('Shift+PageDown', '2028-03-28')
  await move('Shift+PageUp', '2027-03-28')
  await move('PageUp', '2027-02-28')
  await page.keyboard.press('Enter')
  await expect(live.filter({ hasText: /Start selected, choose end/i }).first()).toBeAttached()
  await move('ArrowRight', '2027-03-01')
  await page.keyboard.press('Space')
  expect(await changes(page)).toEqual([start('2027-02-28'), range('2027-02-28', '2027-03-01')])

  for (const width of [639, 640]) {
    await page.getByRole('main').evaluate((main, width) => { main.style.width = width + 'px' }, width)
    await expect(grids).toHaveCount(width === 639 ? 1 : 2)
    await focused(page, '2027-03-01')
  }

  await mount({ width: 760, mode: 'range', today: jan })
  await focusCalendar(page)
  await focused(page, jan)
  const weekInfo = await page.evaluate(() => 'getWeekInfo' in Intl.Locale.prototype || 'weekInfo' in Intl.Locale.prototype)
  await expect(grids.first().getByRole('columnheader').first()).toHaveAccessibleName(weekInfo ? /^Su/ : /^Mo/)
  await move('End', weekInfo ? '2027-02-06' : jan)
  if (!weekInfo) await move('Home', '2027-01-25')
  await move(weekInfo ? 'Home' : 'End', jan)
  await page.locator('vertique-calendar').evaluate(el =>
    (el as any).context.locale.update({ languages: ['ar'], formatLocale: 'ar-EG' }))
  await expect(grids.first()).toHaveAccessibleName(/يناير/)
  await focusCalendar(page)
  await move('ArrowLeft', blocked)
  await move('ArrowRight', jan)
  expect(await changes(page)).toEqual([])
  await scan(page)
})
