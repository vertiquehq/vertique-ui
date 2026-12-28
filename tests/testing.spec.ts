import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('the DOM helpers group detached controls and find them across open shadow roots', async ({ page }) => {
  const entry = new URL('../packages/vertique-ui-testing/dist/dom.js', import.meta.url)
  const source = await readFile(entry, 'base64')
  const result = await page.evaluate(async url => {
    const { mount, labelled, deepAll } = await import(url)
    const save = mount('button', { textContent: 'Save', disabled: true })
    const detached = save.parentNode === null
    const host = mount('div')
    host.attachShadow({ mode: 'open' }).append(mount('button', { textContent: 'Cancel' }))
    const group = labelled('Actions', save, host)
    document.body.append(group)
    const buttons = deepAll(group, 'button').map((button: Element) => button.textContent)
    const fromHost = deepAll(host, 'button').map((button: Element) => button.textContent)
    return { detached, buttons: buttons.sort(), fromHost }
  }, 'data:text/javascript;base64,' + source)

  expect(result).toEqual({ detached: true, buttons: ['Cancel', 'Save'], fromHost: ['Cancel'] })
  const actions = page.getByRole('group', { name: 'Actions' })
  await expect(actions.getByRole('button', { name: 'Save' })).toBeDisabled()
  await expect(actions.getByRole('button', { name: 'Cancel' })).toBeVisible()
})
