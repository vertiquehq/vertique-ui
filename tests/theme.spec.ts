import { test as base, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { builtConsumerHost, prefix, type Host } from './hosts.js'

// The theme is a stylesheet plus custom properties. These journeys read what the browser paints from the
// packed tokens (exposed by the host page) and from a brand sheet that the host serves from its own origin.

type Mode = 'light' | 'dark'
type Tokens = Record<string, readonly [string, string]>

const test = base.extend<{ app: { page: Page; host: Host; tokens: Tokens } }>({
  app: async ({ page }, use) => {
    page.setDefaultTimeout(8000)
    const host = await builtConsumerHost()
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await page.addInitScript(() => {
      Object.assign(window, { violations: [] as string[] })
      document.addEventListener('securitypolicyviolation', event => (window as any).violations.push(event.violatedDirective))
    })
    try {
      await page.goto(host.url + 'overview')
      await page.getByRole('heading', { name: 'Overview', level: 2 }).waitFor()
      const tokens = await page.evaluate(() => (window as any).consumerEvidence.tokens as Tokens)
      await use({ page, host, tokens })
      expect(errors).toEqual([])
      expect(await page.evaluate(() => (window as any).violations)).toEqual([])
    } finally { host.close() }
  },
})

const rgb = (hex: string): string => {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`
}
const pick = (tokens: Tokens, name: string, mode: Mode): string => rgb(tokens[name]![mode === 'light' ? 0 : 1]!)

/** What the document and the console paint right now. */
const paint = (page: Page) => page.evaluate(() => {
  const shell = document.querySelector('vertique-console')!
  return { page: getComputedStyle(document.documentElement).backgroundColor, text: getComputedStyle(shell).color, scheme: getComputedStyle(shell).colorScheme }
})

for (const mode of ['light', 'dark'] as const) {
  test(`the stylesheet and the console follow the system in ${mode} mode`, async ({ app }) => {
    await app.page.emulateMedia({ colorScheme: mode })
    await expect.poll(() => paint(app.page)).toMatchObject({ page: pick(app.tokens, 'bg', mode), text: pick(app.tokens, 'ink', mode) })
  })
}

test('an explicit mode on the console overrides the system and removing it returns to the system', async ({ app }) => {
  await app.page.emulateMedia({ colorScheme: 'light' })
  await app.page.evaluate(() => document.querySelector('vertique-console')!.setAttribute('data-theme', 'dark'))
  await expect.poll(() => paint(app.page)).toMatchObject({ text: pick(app.tokens, 'ink', 'dark'), page: pick(app.tokens, 'bg', 'light') })
  await app.page.evaluate(() => document.querySelector('vertique-console')!.removeAttribute('data-theme'))
  await expect.poll(() => paint(app.page)).toMatchObject({ text: pick(app.tokens, 'ink', 'light') })
})

test('an explicit mode on the page switches the whole document', async ({ app }) => {
  await app.page.emulateMedia({ colorScheme: 'light' })
  await app.page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'))
  await expect.poll(() => paint(app.page)).toMatchObject({ page: pick(app.tokens, 'bg', 'dark'), text: pick(app.tokens, 'ink', 'dark') })
})

for (const mode of ['light', 'dark'] as const) {
  test(`row headings share cell dividers and hover fill in ${mode} mode`, async ({ app: { page } }) => {
    await page.emulateMedia({ colorScheme: mode })
    await page.getByRole('navigation', { name: 'Console navigation' }).getByRole('link', { name: 'Items', exact: true }).click()
    const row = page.getByRole('table', { name: 'Items' }).locator('tbody tr').first()
    const heading = row.getByRole('rowheader')
    const cell = row.getByRole('cell').first()
    for (const property of ['border-bottom', 'padding', 'vertical-align']) {
      const expected = await cell.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property)
      await expect(heading).toHaveCSS(property, expected, { timeout: 1000 })
    }
    await cell.hover()
    const fill = await cell.evaluate(el => getComputedStyle(el).backgroundColor)
    await expect(heading).toHaveCSS('background-color', fill)
  })

  test(`an accent sheet from the host restyles nested shadow roots in ${mode} mode and leaving it restores the defaults`, async ({ app }) => {
    const { page, host, tokens } = app
    await page.emulateMedia({ colorScheme: mode })
    await page.getByRole('navigation', { name: 'Console navigation' }).getByRole('link', { name: 'Items', exact: true }).click()
    const table = page.getByRole('table', { name: 'Items' })
    await expect(table.getByRole('rowheader').first()).toBeVisible()

    const inner = () => page.evaluate(() => {
      const shell = document.querySelector('vertique-console')!
      const element = shell.querySelector('vertique-table') ?? document.querySelector('vertique-console')!.shadowRoot!.querySelector('vertique-table')!
      const control = element.shadowRoot!.querySelector('button')!
      return { primary: getComputedStyle(control).getPropertyValue('--vq-primary').trim(), ink: getComputedStyle(control).getPropertyValue('--vq-ink').trim() }
    })
    expect((await inner()).primary).not.toContain('12, 110, 60')

    // Served from the host's own origin, so the style policy stays as strict as it is.
    await page.route('**/accent.css', route => route.fulfill({
      contentType: 'text/css',
      body: 'body{--vq-theme-primary:rgb(12, 110, 60);--vq-theme-ink:light-dark(rgb(5, 6, 7), rgb(240, 241, 242))}'
    }))
    await page.addStyleTag({ url: host.url + 'accent.css' })
    await expect.poll(async () => (await inner()).primary).toBe('rgb(12, 110, 60)')
    // A paired override follows the mode, resolved where it is used.
    await expect.poll(() => paint(page)).toMatchObject({ text: mode === 'light' ? 'rgb(5, 6, 7)' : 'rgb(240, 241, 242)' })

    await page.evaluate(() => document.querySelectorAll('link[href$="accent.css"]').forEach(link => link.remove()))
    await expect.poll(async () => (await inner()).primary).not.toBe('rgb(12, 110, 60)')
    await expect.poll(() => paint(page)).toMatchObject({ text: pick(tokens, 'ink', mode) })
  })
}

// One scan per page state, because a scan walks every open shadow root. Failures list the rule and the target.
const scan = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([])
}

for (const mode of ['light', 'dark'] as const) {
  test(`the overview, the table and the form have no accessibility violations in ${mode} mode`, async ({ app }) => {
    const { page, host } = app
    await page.emulateMedia({ colorScheme: mode })
    // Load each page in its target scheme. A scan during a theme transition mixes two palettes.
    await page.goto(host.url + 'overview')
    await expect(page.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible()
    await scan(page)
    await page.goto(host.url + 'items')
    await expect(page.getByRole('table', { name: 'Items' }).getByRole('rowheader').first()).toBeVisible()
    await scan(page)
    await page.goto(host.url + 'edit?id=it-3')
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Lantern')
    await scan(page)
    expect(new URL(page.url()).pathname).toBe(prefix + 'edit')
  })
}
