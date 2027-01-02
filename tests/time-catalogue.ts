import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { here, serve } from './hosts.js'

const directory = join(here, '../catalogue/storybook-static')
export const modes = ['light', 'dark', 'forced', 'ar', 'pseudo'] as const
const generated = ['empty-dates', 'date-and-time', 'supplied-time', 'disabled-dates', 'invalid-dates', 'exact-timestamp']
  .map(name => 'forms-vertique-form--' + name)

async function stories() {
  const { entries } = JSON.parse(await readFile(join(directory, 'index.json'), 'utf8'))
  const ids = Object.keys(entries).filter(id => entries[id].type === 'story' &&
    (id.startsWith('time-') || id.startsWith('forms-hand-built-filters--') || generated.includes(id)))
  expect(ids).toEqual(expect.arrayContaining([...generated, 'forms-hand-built-filters--status',
    'time-range-picker--multiple-fields', 'time-range-picker--custom']))
  for (const [name, count] of [['calendar', 5], ['date-fields', 12], ['range-picker', 7]] as const) {
    expect(ids.filter(id => id.startsWith('time-' + name + '--')).length).toBeGreaterThanOrEqual(count)
  }
  return ids
}

async function scan(page: Page, id: string) {
  const { violations } = await new AxeBuilder({ page }).include('.vqs-stage')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze()
  expect.soft(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)]), id).toEqual([])
}

const targets = 'input:not([type=hidden]), button, select, [role=gridcell][data-day]'

async function layout(stage: Locator, name: string) {
  const problems = await stage.evaluate((stage, targets) => {
    const issues: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) issues.push('Page overflows horizontally')
    function check(root: Element | ShadowRoot) {
      for (const element of root.querySelectorAll('*')) {
        if (element.shadowRoot) check(element.shadowRoot)
        const box = element.getBoundingClientRect()
        if (!box.width || !box.height) continue
        if (element.matches(targets)) {
          if (box.width < 24 || box.height < 24) issues.push(element.localName + ' ' + box.width + '×' + box.height)
          if (box.left < -1 || box.right > innerWidth + 1) issues.push(element.localName + ' off screen')
        }
        // Editors scroll their values and the popover may scroll vertically. A clipped live
        // region is deliberately available only to assistive technology.
        if (element.matches('input, select')) continue
        const style = getComputedStyle(element)
        if (element.matches('[role=status], [aria-live]') && box.width <= 1 && box.height <= 1 &&
            style.clipPath !== 'none') continue
        if (element.clientWidth && element.scrollWidth > element.clientWidth + 1 &&
            style.overflowX !== 'visible') issues.push(element.localName + ' clipped horizontally')
        if (element.clientHeight && element.scrollHeight > element.clientHeight + 1 &&
            ['hidden', 'clip'].includes(style.overflowY)) issues.push(element.localName + ' clipped vertically')
      }
    }
    check(stage)
    return issues
  }, targets)
  expect.soft(problems, name).toEqual([])
}

async function focusAndContrast(enabled: Locator, id: string) {
  await enabled.scrollIntoViewIfNeeded()
  await enabled.press('Shift')
  await expect(enabled).toBeFocused()
  await expect(enabled).toBeInViewport()
  const result = await enabled.evaluate(el => {
    const style = getComputedStyle(el)
    const box = el.getBoundingClientRect()
    const hit = (el.getRootNode() as Document | ShadowRoot).elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    // Walk through shadow hosts to include the surface behind a transparent calendar
    // button or day. Composite translucent colours before comparing luminance.
    const layers: string[] = []
    let node: Element | null = el
    while (node) {
      const root = node.getRootNode()
      node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
      if (node) layers.unshift(getComputedStyle(node).backgroundColor)
    }
    const paint = document.createElement('canvas').getContext('2d')!
    function luminance(...colors: string[]) {
      for (const color of ['white', ...layers, ...colors]) {
        paint.fillStyle = color
        paint.fillRect(0, 0, 1, 1)
      }
      const [r, g, b] = Array.from(paint.getImageData(0, 0, 1, 1).data).map(n => n / 255)
        .map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: number, b: number) => {
      const [low, high] = [a, b].sort((a, b) => a - b)
      return (high + 0.05) / (low + 0.05)
    }
    const inside = Number.parseFloat(style.outlineOffset) < 0 ? [style.backgroundColor] : []
    // Selected endpoints use a filled cell, with a separate border in forced colours.
    const boundary = el.matches('[role=gridcell][aria-selected=true]') && !Number.parseFloat(style.borderTopWidth)
      ? style.backgroundColor : style.borderTopColor
    return {
      visible: el.matches(':focus-visible') && el.contains(hit) && style.outlineStyle !== 'none' &&
        Number.parseFloat(style.outlineWidth) > 0,
      focus: ratio(luminance(...inside, style.outlineColor), luminance(...inside)),
      border: ratio(luminance(boundary), luminance())
    }
  })
  expect.soft(result.visible, id + ' focus').toBe(true)
  expect.soft(result.focus, id + ' focus contrast').toBeGreaterThanOrEqual(3)
  expect.soft(result.border, id + ' boundary contrast').toBeGreaterThanOrEqual(3)
}

async function dialogControls(dialog: Locator, id: string) {
  // The dialog opened by touch. Switch to keyboard modality before probing focus rings.
  await dialog.page().keyboard.press('Tab')
  await focusAndContrast(dialog.getByRole('radio', { checked: true }), id + ' selected preset')
  await focusAndContrast(dialog.getByRole('radio', { checked: false }).first(), id + ' alternative preset')
  if (id === 'time-range-picker--multiple-fields') {
    const switches = dialog.getByRole('combobox')
    await expect(switches).toHaveCount(2)
    await focusAndContrast(switches.nth(0), id + ' field')
    await focusAndContrast(switches.nth(1), id + ' zone')
  }
  if (id === 'time-range-picker--custom') {
    const editors = dialog.getByRole('textbox')
    await expect(editors).toHaveCount(4)
    for (const [index, label] of ['start date', 'start time', 'end date', 'end time'].entries()) {
      await focusAndContrast(editors.nth(index), id + ' ' + label)
    }
    const navigation = dialog.locator('vertique-calendar').getByRole('button')
    await expect(navigation).toHaveCount(2)
    await focusAndContrast(navigation.first(), id + ' previous month')
    await focusAndContrast(navigation.last(), id + ' next month')
    const selected = dialog.getByRole('gridcell', { selected: true })
    await expect(selected).toHaveCount(8)
    await focusAndContrast(selected.first(), id + ' range start')
    await focusAndContrast(selected.last(), id + ' range end')
    const actions = dialog.locator('.actions').getByRole('button')
    await expect(actions).toHaveCount(2)
    await focusAndContrast(actions.first(), id + ' cancel')
    await focusAndContrast(actions.last(), id + ' apply')
  }
}

async function enlargeText(stage: Locator) {
  await stage.evaluate(stage => {
    document.documentElement.style.fontSize = '200%'
    const sheet = new CSSStyleSheet()
    sheet.replaceSync('* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important } p { margin-block-end: 2em !important }')
    function override(root: Document | ShadowRoot) {
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) override(el.shadowRoot)
    }
    override(stage.ownerDocument)
  })
}

export async function catalogueMatrix(page: Page, mode: typeof modes[number]) {
  // The static Storybook preview has inline scripts. Packed application hosts keep their strict policy.
  const server = await serve({ files: file => join(directory, file), headers: { 'Content-Security-Policy': '' } })
  try {
    const theme = mode === 'dark' ? 'dark' : 'light'
    const language = mode === 'ar' || mode === 'pseudo' ? mode : 'en'
    await page.emulateMedia({ colorScheme: theme, forcedColors: mode === 'forced' ? 'active' : 'none', reducedMotion: 'reduce' })
    for (const id of await stories()) await test.step(id, async () => {
      await page.setViewportSize({ width: 320, height: 800 })
      // Run axe explicitly, avoiding a race with the addon running axe on the same document.
      const globals = 'theme:' + theme + ';language:' + language + ';a11y.manual:!true'
      await page.goto(server.url + 'iframe.html?viewMode=story&id=' + id + '&globals=' + globals)
      const stage = page.locator('.vqs-stage')
      await expect(stage).toBeVisible()
      await expect(page.locator('vq-stage')).toHaveAttribute('data-theme', theme)
      await expect(page.locator('vq-stage')).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr')
      if (id.startsWith('time-calendar-')) await expect(stage.locator('vertique-calendar')).toBeVisible()
      if (id.startsWith('forms-hand-')) await expect(stage.locator('input')).toHaveValue('open')
      await expect(stage.locator('input, button, [role=alert], [role=status]').filter({ visible: true }).first()).toBeVisible()
      await scan(page, id)
      await layout(stage, id + ' at 320px')
      const enabled = stage.locator('button:enabled, input:enabled, select:enabled, [role=gridcell][tabindex="0"]').first()
      if (await enabled.count()) await focusAndContrast(enabled, id)
      if (id.startsWith('time-range-picker-') && id !== 'time-range-picker--invalid') {
        if (id === 'time-range-picker--multiple-fields') {
          // Keep the zone switch present even on runners whose local zone is UTC.
          await stage.locator('vertique-time-range-picker').evaluate(el => {
            Object.assign(el, { timeZones: ['UTC', 'Europe/Helsinki'] })
          })
        }
        await stage.getByRole('button').first().tap()
        const dialog = stage.getByRole('dialog')
        await expect(dialog).toBeVisible()
        if (await dialog.getByRole('textbox').count()) await expect(dialog.getByRole('grid').first()).toBeVisible()
        await scan(page, id + ' open')
        await layout(stage, id + ' open')
        await dialogControls(dialog, id)
      }
      await enlargeText(stage)
      await layout(stage, id + ' at 320px with enlarged and spaced text')
      await page.setViewportSize({ width: 1280, height: 960 })
      // Allow the calendar's resize observer and scheduled render to settle.
      if (await stage.locator('vertique-calendar').count()) {
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      }
      await layout(stage, id + ' with enlarged and spaced text')
    })
  } finally { server.close() }
}
