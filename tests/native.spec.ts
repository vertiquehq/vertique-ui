import { expect, test } from '@playwright/test'
import { builtConsumerHost } from './hosts.js'

test('native view upgrades, redraws and releases its session without a renderer', async ({ page }) => {
  const host = await builtConsumerHost('native')
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  try {
    await page.goto(host.url)
    const view = page.locator('inventory-count')
    await expect(view).toHaveText('Items')
    await expect(view.locator('svg[data-flip] path').first()).toBeAttached()
    await expect(view.locator('svg')).toHaveAttribute('aria-hidden', 'true')
    await expect(view.locator('svg')).toHaveCSS('inline-size', /[1-9][0-9.]*px/)
    expect(await view.evaluate(el => el.shadowRoot?.adoptedStyleSheets.length)).toBe(1)
    await page.click('#locale')
    await expect(view).toHaveAttribute('dir', 'rtl')
    await expect(view).toHaveAttribute('lang', 'ar')
    await page.click('#detach')
    await expect(view).toHaveAttribute('data-cancelled', 'yes')
    await expect(view).toHaveText('Items')
    await page.click('#replace')
    await expect(view).toHaveText('Unavailable')
    await page.click('#end')
    await expect(view).toHaveAttribute('lang', 'fi')
    await expect(view).not.toHaveAttribute('dir')
    expect(errors).toEqual([])
  } finally { host.close() }
})

test('confirmation remains usable when the browser rejects stylesheet construction', async ({ page }) => {
  const host = await builtConsumerHost('native')
  try {
    await page.goto(host.url)
    await expect(page.locator('inventory-count')).toHaveText('Items')
    await page.evaluate(() => {
      CSSStyleSheet.prototype.replaceSync = () => { throw new Error('Unsupported') }
    })
    await page.click('#ask')
    await expect(page.getByRole('button', { name: 'Keep' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('#ask')).toHaveAttribute('data-answer', 'false')
    await page.click('#ask')
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.locator('#ask')).toHaveAttribute('data-answer', 'true')
  } finally { host.close() }
})
