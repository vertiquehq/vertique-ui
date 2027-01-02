import { expect, test, type Locator, type Page } from '@playwright/test'
import { catalogueMatrix, modes } from './time-catalogue.js'
import { packedHost } from './time-distribution-host.js'

test.use({ hasTouch: true, reducedMotion: 'reduce' })

const generated = (section: Locator) => section.locator('vertique-form')
const picker = (section: Locator) => section.locator('vertique-time-range-picker')
const trigger = (section: Locator) => picker(section).getByRole('button', { name: /Time range/ })
const radio = (section: Locator, name: string) => picker(section).getByRole('radio', { name, exact: true })
const text = (section: Locator, name: string) => section.getByRole('textbox', { name, exact: true })
const apply = (section: Locator) => picker(section).getByRole('button', { name: 'Apply', exact: true })
const state = (section: Locator) => section.evaluate(async el => {
  await (window as any).hosts[el.id].validation
  const { calls, failure, requests, submissions } = (window as any).hosts[el.id]
  return { calls, failure, requests, submissions }
})
const restore = (section: Locator, selection: object) => picker(section).evaluate((el, selection) => {
  Object.assign(el, { selection, resolvedRange: undefined })
}, selection)

const yesterday = { from: '2027-01-01T12:00:00.123456Z' }
const instant = '2026-03-08T07:30:00Z'

async function editGap(page: Page, section: Locator) {
  const widget = generated(section)
  const at = text(widget, 'Start time')
  await at.fill('2026-03-08T02:30')
  await at.press('Tab')
  await expect(at).toHaveValue('2026-03-08T03:30:00')
  await section.getByRole('button', { name: 'Save' }).click()
  expect((await state(section)).submissions).toEqual([{ day: '2027-01-02', at: instant }])
  await widget.getByRole('button', { name: 'Choose date for Start time' }).press('Enter')
  await expect(widget.locator('[data-day="2026-03-08"]')).toBeFocused()
  await page.keyboard.press('Escape')

  await trigger(section).press('Enter')
  await radio(section, 'Custom').click()
  await expect(picker(section).getByRole('grid').first()).toBeVisible()
  await text(picker(section), 'Start date').fill('2026-03-08')
  await text(picker(section), 'Start time').fill('02:30')
  await apply(section).click()
  expect((await state(section)).requests).toEqual([{ from: instant }])
}

async function checkZone(page: Page, section: Locator, wall: string) {
  await expect(text(generated(section), 'Start time')).toHaveValue('2026-03-08T' + wall)
  await trigger(section).press('Enter')
  await expect(text(picker(section), 'Start time')).toHaveValue(wall)
  await page.keyboard.press('Escape')
  expect((await state(section)).calls).toBe(1)
}

for (const channel of ['npm', 'Java'] as const) test.describe(channel, () => {
  test('Archive parity', async ({ page }) => {
    await packedHost(page, channel, 'native', async (downloads, calendar) => {
      const first = page.locator('#first')
      const form = first.locator('form')
      await text(form, 'Arrival').fill('2027-01-03')
      await text(form, 'Departure').fill('2027-01-04T10:15')
      await form.getByRole('button', { name: 'Choose date for Arrival' }).press('Enter')
      const selected = form.locator('[data-day="2027-01-03"]')
      await expect(selected).toBeFocused()
      await selected.press('ArrowRight')
      await page.keyboard.press('Enter')
      await expect(text(form, 'Arrival')).toHaveValue('2027-01-04')
      expect(await form.evaluate(el => Object.fromEntries(new FormData(el as HTMLFormElement)))).toEqual({
        arrival: '2027-01-04', departure: '2027-01-04T15:15:00Z', note: ''
      })
      await editGap(page, first)
      expect(downloads.filter(url => url.endsWith('/' + calendar))).toHaveLength(1)
    })
  })

  test('Native Temporal', async ({ page }) => {
    await packedHost(page, channel, 'native', async () => {
      const results = await page.evaluate(() => {
        const { service, calls, failure } = (window as any).hosts.first
        const windowStart = () => service.resolveRange({
          selection: { field: 'created', preset: '24h' }, now: '2027-01-02T12:00:00.123456Z',
          timeZone: 'UTC', firstDayOfWeek: 1
        })
        return {
          native: typeof Reflect.get(globalThis, 'Temporal')?.Instant?.from, available: service.civilAvailable,
          starts: [windowStart(), windowStart()], calls, failure
        }
      })
      const expected = { ok: true, range: yesterday, constrained: false }
      expect(results).toEqual({ native: 'function', available: true, starts: [expected, expected], calls: 0, failure: undefined })
    })
  })

  for (const incomplete of [false, true]) test.describe(incomplete ? 'incomplete API' : 'missing API', () => {
    test('Host fallback', async ({ page }) => {
      await packedHost(page, channel, 'fallback', async () => {
        const first = page.locator('#first')
        const second = page.locator('#second')
        for (const section of [first, second]) {
          expect(await section.evaluate(el => {
            const { service } = (window as any).hosts[el.id]
            return [service.toInstant('2026-03-08T02:30', 'America/New_York')]
          })).toEqual([instant])
          await editGap(page, section)
          await checkZone(page, section, '03:30:00')
        }
        await page.evaluate(() => (window as any).hosts.first.locale.update({ timeZone: 'UTC' }))
        await checkZone(page, first, '07:30:00')
        await checkZone(page, second, '03:30:00')
        expect(await page.evaluate(() => Reflect.get(globalThis, 'Temporal'))).toEqual(incomplete ? { Instant: {} } : undefined)
      }, incomplete)
    })
  })

  test('Unavailable time service', async ({ page }) => {
    for (const loader of ['absent', 'throw', 'reject', 'incompatible'] as const) await test.step(loader, async () => {
      await packedHost(page, channel, loader, async () => {
        const first = page.locator('#first')
        const widget = generated(first)
        const day = widget.getByLabel('Due date')
        const at = text(widget, 'Start time')
        const save = first.getByRole('button', { name: 'Save' })
        await expect(widget.getByText('Calendar editing is unavailable in this browser.').first()).toBeVisible()
        await expect(first.getByText('Private loader details')).toHaveCount(0)
        await expect(day).toHaveAttribute('type', 'date')
        await day.fill('2027-01-03')
        await at.fill('2027-01-01T12:30:00')
        await save.click()
        await expect(at).toHaveAttribute('aria-invalid', 'true')
        expect((await state(first)).submissions).toEqual([])
        const exact = '2027-01-01T12:30:00.123456789Z'
        await at.fill(exact)
        await save.click()

        const form = first.locator('form')
        await text(form, 'Note').fill('Still editable')
        for (const tag of ['vertique-date-field', 'vertique-date-time-field']) {
          await expect(form.locator(tag).getByRole('button')).toBeDisabled()
          expect(await form.locator(tag).evaluate(el => el.matches(':invalid'))).toBe(true)
        }
        expect(await form.evaluate(el => Object.fromEntries(new FormData(el as HTMLFormElement)))).toEqual({ note: 'Still editable' })
        await trigger(first).press('Enter')
        for (const name of ['Custom', 'Today']) await expect(radio(first, name)).toBeDisabled()
        await page.keyboard.press('Escape')
        expect(await state(first)).toEqual({
          calls: loader === 'absent' ? 0 : 1, failure: 'TimeConfigurationError',
          requests: [], submissions: [{ day: '2027-01-03', at: exact }]
        })
      })
    })
  })

  test('Exact ranges without Temporal', async ({ page }) => {
    await packedHost(page, channel, 'absent', async () => {
      const first = page.locator('#first')
      const cap = { before: '2027-01-02T11:00:00Z' }
      const bounds = { from: '2027-01-02T10:00:00.000001Z' }
      const day = { ...yesterday, ...cap }
      const requests = [day, cap, { ...bounds, ...cap }]
      for (const name of ['Last 24 hours', 'Any time']) {
        await trigger(first).press('Enter')
        await radio(first, name).click()
      }
      await restore(first, { field: 'created', preset: 'custom', bounds })
      await trigger(first).press('Enter')
      await expect(picker(first).getByRole('dialog')).toContainText('10:00:00.000001')
      await apply(first).click()
      expect((await state(first)).requests).toEqual(requests)

      await restore(first, { field: 'created', preset: 'today' })
      await expect(picker(first).getByRole('alert').first()).toBeVisible()
      expect(await picker(first).evaluate(el => (el as any).checkValidity())).toBe(false)
      await trigger(first).press('Enter')
      await expect(radio(first, 'Today')).toBeChecked()
      await expect(radio(first, 'Today')).toBeDisabled()
      await expect(picker(first).getByRole('radio', { disabled: false }).first()).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(trigger(first)).toBeFocused()
      await expect(trigger(first)).toHaveAccessibleName(/Today/)
      expect((await state(first)).requests).toEqual(requests)
      await trigger(first).press('Enter')
      await radio(first, 'Last 24 hours').press('Space')
      expect((await state(first)).requests).toEqual([...requests, day])
    })
  })
})

for (const mode of modes) test.describe(mode, () => {
  test('Visual matrix', async ({ page }) => {
    test.setTimeout(180_000)
    await catalogueMatrix(page, mode)
  })
})
