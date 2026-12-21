import { expect, test as base } from '@playwright/test'
import { builtConsumerHost, frameworks, policy } from './hosts.js'

for (const framework of frameworks) {
  const test = base.extend<{ editor: void }>({
    editor: [async ({ page }, use) => {
      const host = await builtConsumerHost(framework)
      const failures: string[] = []
      page.on('pageerror', error => failures.push(error.message))
      page.on('console', message => { if (message.type() === 'error') failures.push(message.text()) })
      page.on('request', request => {
        if (new URL(request.url()).origin !== host.origin) failures.push(request.url())
      })
      await page.addInitScript(() => document.addEventListener('securitypolicyviolation', event => {
        console.error('Policy violation: ' + event.violatedDirective)
      }))
      try {
        const response = await page.goto(host.url)
        expect(response?.headers()['content-security-policy']).toBe(policy)
        await expect(page.getByRole('table', { name: 'Items' })).toBeVisible()
        await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Tent')
        expect(await page.evaluate(() => {
          const table = document.querySelector('vertique-table')!
          const form = document.querySelector('vertique-form')!
          return {
            console: Boolean(customElements.get('vertique-console')),
            shared: 'context' in form && 'context' in table && Boolean(form.context && form.context === table.context),
            attributes: ['context', 'rows', 'columns', 'schema', 'values'].filter(key =>
              table.hasAttribute(key) || form.hasAttribute(key)),
          }
        })).toEqual({ console: false, shared: true, attributes: [] })
        await use()
        expect(failures).toEqual([])
      } finally { host.close() }
    }, { auto: true }],
  })

  test.describe(framework, () => {
    test('row selection updates the form once and survives remount without an echo', async ({ page }) => {
      const name = page.getByRole('textbox', { name: 'Name' })
      const anchor = page.getByRole('button', { name: 'Anchor' })
      const events = page.locator('#events')
      const toggle = page.getByRole('button', { name: 'Toggle editor' })
      await expect(events).toHaveText('0')
      await expect(page.getByRole('rowheader')).toHaveText(['Tent', 'Anchor'])
      await page.evaluate(() => {
        document.addEventListener('vertique-table-sort', event => {
          const { columnId, direction } = (event as CustomEvent).detail
          document.body.dataset.sort = (document.body.dataset.sort ?? '') + columnId + ':' + direction
        })
      })
      await page.getByRole('button', { name: 'Item', exact: true }).click()
      await expect(page.locator('body')).toHaveAttribute('data-sort', 'name:ascending')
      await expect(page.getByRole('rowheader')).toHaveText(['Tent', 'Anchor'])
      await page.getByRole('button', { name: 'Validate' }).click()
      await expect(page.locator('#result')).toContainText('Tent')
      await anchor.press('Enter')
      await expect(page.locator('#result')).toBeEmpty()
      await expect(events).toHaveText('1')
      await expect(name).toHaveValue('Anchor')
      await expect(anchor).toHaveAttribute('aria-current', 'true')
      await name.fill('Changed anchor')
      await page.getByRole('button', { name: 'Validate' }).click()
      await expect(page.locator('#result')).toContainText('Changed anchor')
      await expect(page.locator('[data-dirty="true"]')).toHaveCount(1)
      await toggle.click()
      await expect(page.locator('vertique-form, vertique-table')).toHaveCount(0)
      await toggle.click()
      await expect(name).toHaveValue('Anchor')
      await expect(page.locator('[data-dirty="false"]')).toHaveCount(1)
      await expect(page.locator('#result')).toBeEmpty()
      await expect(anchor).toHaveAttribute('aria-current', 'true')
      await expect(events).toHaveText('1')
      await page.getByRole('button', { name: 'Tent' }).click()
      await expect(name).toHaveValue('Tent')
      await expect(events).toHaveText('2')
    })

    test('the host receives dirty state, rejects invalid input and reads an exact decimal', async ({ page }) => {
      const name = page.getByRole('textbox', { name: 'Name' })
      const amount = page.getByRole('textbox', { name: 'Amount' })
      const validate = page.getByRole('button', { name: 'Validate' })
      await name.fill('ab')
      await expect(page.locator('[data-dirty="true"]')).toHaveCount(1)
      await validate.click()
      await expect(page.locator('#result')).toHaveText('Invalid')
      await expect(name).toHaveAttribute('aria-invalid', 'true')
      await name.fill('Hiking tent')
      await amount.fill('9007199254740993.50')
      await validate.click()
      await expect(page.locator('#result')).toContainText('Hiking tent')
      expect(JSON.parse(await page.locator('#result').innerText())).toEqual({
        name: 'Hiking tent', amount: '9007199254740993.50',
      })
      await expect(page.locator('#events')).toHaveText('0')
      await name.fill('Tent')
      await amount.fill('120.50')
      await expect(page.locator('[data-dirty="false"]')).toHaveCount(1)
    })
  })
}
