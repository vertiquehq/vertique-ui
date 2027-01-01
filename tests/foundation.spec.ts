import { test as base, expect, type Page } from '@playwright/test'
import { builtConsumerHost, policy, prefix, type Host } from './hosts.js'

// A host built from the six packed packages only, served under a URL prefix with a strict policy.
// The page is a console with a table view and a form view, a request handler that talks to the host's
// own JSON API, and a caller that holds read and write actions but no administration action.

interface Fixture { page: Page; host: Host; errors: string[]; requests: string[] }

const test = base.extend<{ app: Fixture }>({
  app: async ({ page }, use) => {
    page.setDefaultTimeout(8000)
    const host = await builtConsumerHost()
    const errors: string[] = []
    const requests: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    // The browser logs every refused response; the form journey provokes exactly one, a 422, on purpose.
    page.on('console', message => { if (message.type() === 'error' && !/status of 422\b/.test(message.text())) errors.push(message.text()) })
    page.on('request', request => requests.push(request.url()))
    await page.addInitScript(() => {
      Object.assign(window, { violations: [] as string[] })
      document.addEventListener('securitypolicyviolation', event => (window as any).violations.push(`${event.violatedDirective} ${event.blockedURI}`))
    })
    try {
      await use({ page, host, errors, requests })
      // Every journey ends clean: no script error, no refused resource, nothing requested off the prefix.
      expect(errors).toEqual([])
      expect(requests.filter(url => !url.startsWith(host.url))).toEqual([])
      expect(await page.evaluate(() => (window as any).violations).catch(() => [])).toEqual([])
    } finally { host.close() }
  },
})

const nav = (page: Page) => page.getByRole('navigation', { name: 'Console navigation' })
const rows = (page: Page) => page.getByRole('table', { name: 'Items' }).getByRole('rowheader')
const pathOf = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search
const apiCalls = (host: Host) => host.log.filter(line => line.includes(prefix + 'api/'))

async function openItems({ page, host }: Fixture) {
  await page.goto(host.url + 'overview')
  await nav(page).getByRole('link', { name: 'Items', exact: true }).click()
  await expect(rows(page)).toHaveText(['Tent', 'Anchor', 'Lantern'])
}

test('the standalone host loads from a prefix under a strict policy with one runtime', async ({ app }) => {
  const { page, host, requests } = app
  const response = await page.goto(host.url + 'overview')
  expect(response?.headers()['content-security-policy']).toBe(policy)
  expect(response?.headers()['content-security-policy']).not.toMatch(/unsafe-|\*|data:/)
  await expect(page.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible()
  await expect(page.getByText('Field supplies', { exact: true })).toBeVisible()
  // The console only lists what the caller may use.
  await expect(nav(page).getByRole('link')).toHaveText(['Overview', 'Items', 'Edit item'])
  await expect(page.getByText('Administration')).toHaveCount(0)

  const scripts = () => requests.filter(url => url.endsWith('.js')).length
  const before = scripts()
  await nav(page).getByRole('link', { name: 'Items', exact: true }).click()
  await expect(rows(page)).toHaveText(['Tent', 'Anchor', 'Lantern'])
  // The table is a separate module that loads the first time the view opens, not with the page.
  expect(scripts()).toBeGreaterThan(before)
  expect(pathOf(page)).toBe(prefix + 'items')
  expect(await page.evaluate(() => (window as any).litElementVersions?.length)).toBe(1)
  // Constructed style sheets carry the shadow styles: there is no inline style element to refuse.
  expect(await page.evaluate(() => document.querySelector('vertique-console')!.shadowRoot!.adoptedStyleSheets.length)).toBeGreaterThan(0)
  expect(await page.evaluate(() => (window as any).violations)).toEqual([])
})

test('the bare prefix opens the first view the caller may use', async ({ app }) => {
  const { page, host } = app
  await page.goto(host.url)
  await expect(rows(page)).toHaveText(['Tent', 'Anchor', 'Lantern'])
  expect(pathOf(page)).toBe(prefix + 'items')
})

test('a deep link under the prefix opens its view, and a view the caller may not use stays closed', async ({ app }) => {
  const { page, host } = app
  await page.goto(host.url + 'items')
  await expect(rows(page)).toHaveText(['Tent', 'Anchor', 'Lantern'])
  // The administration view requires an action nobody granted: it is not mounted, however it is reached.
  await page.goto(host.url + 'admin')
  await expect(page.getByRole('main').getByRole('heading', { name: "This destination isn't available" })).toBeVisible()
})

test('the table shows the server order and asks the server to filter, sort and page', async ({ app }) => {
  const { page, host } = app
  await openItems(app)
  const table = page.getByRole('table', { name: 'Items' })

  // Sorting is the server's: the table only reports the request and marks the heading.
  const name = table.getByRole('columnheader', { name: 'Name' })
  await name.getByRole('button').click()
  await expect(name).toHaveAttribute('aria-sort', 'ascending')
  await expect(rows(page)).toHaveText(['Anchor', 'Bottle', 'Compass'])
  await name.getByRole('button').click()
  await expect(name).toHaveAttribute('aria-sort', 'descending')
  await expect(rows(page)).toHaveText(['Tent', 'Stove', 'Rope'])
  expect(apiCalls(host).some(line => line.includes('sort=name%3Aasc') || line.includes('sort=name:asc'))).toBe(true)

  // Paging uses the server's opaque cursor and keeps the order.
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(rows(page)).toHaveText(['Lantern', 'Kettle', 'Compass'])
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(rows(page)).toHaveText(['Bottle', 'Anchor'])
  await expect(page.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true')
  await page.getByRole('button', { name: 'Previous' }).click()
  await expect(rows(page)).toHaveText(['Lantern', 'Kettle', 'Compass'])

  // A filter is applied by the server, then ordered by it, never by the page.
  await page.getByRole('combobox', { name: 'Status' }).selectOption('closed')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(rows(page)).toHaveText(['Compass', 'Bottle', 'Anchor'])
  expect(apiCalls(host).some(line => line.includes('status=closed'))).toBe(true)
  await page.getByRole('button', { name: 'Clear filters' }).click()
  await expect(rows(page)).toHaveText(['Tent', 'Stove', 'Rope'])

  // Hiding a column changes the columns, not the rows.
  const before = await rows(page).allTextContents()
  await page.getByText('Columns', { exact: true }).click()
  await page.getByRole('checkbox', { name: 'Owner' }).uncheck()
  await expect(table.getByRole('columnheader', { name: 'Owner' })).toHaveCount(0)
  expect(await rows(page).allTextContents()).toEqual(before)
})

test('a form validates in the browser, shows a server refusal on its field and submits the exact value', async ({ app }) => {
  const { page, host } = app
  await openItems(app)
  await page.getByRole('button', { name: 'Tent', exact: true }).click()
  await expect(page).toHaveURL(host.url + 'edit?id=it-1')
  const name = page.getByRole('textbox', { name: 'Name' })
  await expect(name).toHaveValue('Tent')
  await expect(page.getByRole('textbox', { name: 'Amount' })).toHaveValue('120.50')
  const posts = () => host.log.filter(line => line.startsWith('POST'))

  // The form refuses a draft that breaks its own schema, and nothing is sent.
  await name.fill('ab')
  await page.getByRole('button', { name: 'Save item' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Fix the highlighted fields.' })).toBeVisible()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('vertique-form .field-error:visible')).toHaveCount(1)
  await expect(page.locator('vertique-form').getByRole('alert')).toHaveCount(0)
  expect(posts()).toEqual([])

  // A rule only the server knows comes back as a problem and lands on the field.
  await name.fill('Anchor')
  await page.getByRole('button', { name: 'Save item' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Not saved' })).toBeVisible()
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('vertique-form').getByRole('alert')).toHaveCount(0)
  expect(posts()).toHaveLength(1)

  // A valid draft goes out once, with the money amount still a string.
  await name.fill('Tent tarp')
  await page.getByRole('button', { name: 'Save item' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible()
  expect(posts()).toHaveLength(2)
  const sent = await page.evaluate(() => (window as any).consumerEvidence.seen.filter((call: any) => call.method === 'POST').pop())
  expect(sent.operation).toBe('items.write')
  expect(sent.path).toBe('/items/it-1')
  expect(JSON.parse(sent.body)).toMatchObject({ name: 'Tent tarp', status: 'open', amount: '120.50' })
  expect(typeof JSON.parse(sent.body).amount).toBe('string')

  // A reload at the same address restores the view from the route alone.
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Tent tarp')
})

test('the console is operable from the keyboard: search, open, navigate', async ({ app }) => {
  const { page, host } = app
  await page.goto(host.url + 'overview')
  await page.getByRole('heading', { name: 'Overview', level: 2 }).waitFor()
  await page.keyboard.press('ControlOrMeta+k')
  const search = page.getByRole('combobox', { name: 'Search destinations and commands' })
  await expect(search).toBeFocused()
  await search.fill('items')
  await expect(page.getByRole('option', { name: /Items/ }).first()).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(rows(page)).toHaveText(['Tent', 'Anchor', 'Lantern'])
  expect(pathOf(page)).toBe(prefix + 'items')
  // The skip link moves focus into the main region.
  await page.getByRole('link', { name: 'Skip to content' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})

test('back and forward follow the console route under the prefix', async ({ app }) => {
  const { page, host } = app
  await openItems(app)
  await nav(page).getByRole('link', { name: 'Overview' }).click()
  await expect(page.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible()
  await page.goBack()
  await expect(rows(page)).toHaveText(['Tent', 'Anchor', 'Lantern'])
  expect(pathOf(page)).toBe(prefix + 'items')
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Overview', level: 2 })).toBeVisible()
  expect(new URL(page.url()).origin).toBe(host.origin)
})

// Host-routed use: the host sets `activeView` and keeps the address itself. These journeys start from the
// console-routed page, switch the console to host routing the way a host would, and watch what it reports and
// whether it touches the address. Calls to the history API are counted from before the switch.
async function hostRoute({ page }: Fixture, mode: 'host with basePath' | 'host without basePath' | 'console') {
  await page.evaluate(m => {
    const w = window as any
    w.writes = [] as string[]
    for (const name of ['pushState', 'replaceState'] as const) {
      const original = history[name].bind(history)
      history[name] = (...args: Parameters<History['pushState']>) => { w.writes.push(name); original(...args) }
    }
    w.paramEvents = [] as unknown[]
    w.selectedEvents = [] as unknown[]
    document.addEventListener('vertique-params-changed', event => {
      w.paramEvents.push({ detail: (event as CustomEvent).detail, bubbles: event.bubbles, composed: event.composed })
    })
    document.addEventListener('vertique-view-selected', event => w.selectedEvents.push((event as CustomEvent).detail))
    const shell = document.querySelector('vertique-console') as any
    if (m !== 'console') {
      if (m === 'host without basePath') shell.basePath = undefined
      shell.activeView = 'items'
    }
  }, mode)
}

/** Raises the request a view raises, from its own container, and waits for the console to settle. */
const requestNavigate = (page: Page, detail: unknown) => page.evaluate(async d => {
  const shell = document.querySelector('vertique-console') as any
  shell.shadowRoot.querySelector('.view-root').dispatchEvent(new CustomEvent('vertique-navigate', { bubbles: true, detail: d }))
  await shell.updateComplete
}, detail)

const paramEvents = (page: Page) => page.evaluate(() => (window as any).paramEvents as { detail: unknown; bubbles: boolean; composed: boolean }[])
const historyWrites = (page: Page) => page.evaluate(() => (window as any).writes as string[])

test('a host-routed console reports a parameter-only change with the cleaned parameters', async ({ app }) => {
  const { page } = app
  await openItems(app)
  await hostRoute(app, 'host without basePath')
  await requestNavigate(page, { params: { range: '7d', outcome: 'FAILURE,DENIED', cursor: 'abc', long: 'x'.repeat(257), 'Bad Key': 'x' }, replace: true })
  await requestNavigate(page, { params: { range: '7d', outcome: 'FAILURE', q: 'x'.repeat(256) } })
  expect(await paramEvents(page)).toEqual([
    { detail: { id: 'items', params: { outcome: 'FAILURE,DENIED', range: '7d' }, replace: true }, bubbles: true, composed: true },
    { detail: { id: 'items', params: { outcome: 'FAILURE', q: 'x'.repeat(256), range: '7d' }, replace: false }, bubbles: true, composed: true },
  ])
})

test('the parameter event follows the host routing, not basePath', async ({ app }) => {
  const { page } = app
  const event = (params: Record<string, string>) => [{ detail: { id: 'items', params, replace: false }, bubbles: true, composed: true }]
  // Host-routed with basePath: the event is raised and the console writes no address, now or after the render.
  await openItems(app)
  await hostRoute(app, 'host with basePath')
  await requestNavigate(page, { params: { range: '1h' } })
  expect.soft(await historyWrites(page), 'host-routed with basePath: history writes').toEqual([])
  expect.soft(pathOf(page), 'host-routed with basePath: address').toBe(prefix + 'items')
  expect.soft(await paramEvents(page), 'host-routed with basePath: events').toEqual(event({ range: '1h' }))
  // Host-routed without basePath: the same.
  await openItems(app)
  await hostRoute(app, 'host without basePath')
  await requestNavigate(page, { params: { range: '1h' } })
  expect.soft(await historyWrites(page), 'host-routed without basePath: history writes').toEqual([])
  expect.soft(pathOf(page), 'host-routed without basePath: address').toBe(prefix + 'items')
  expect.soft(await paramEvents(page), 'host-routed without basePath: events').toEqual(event({ range: '1h' }))
  // Console-routed: the console writes the address and raises no event.
  await openItems(app)
  await hostRoute(app, 'console')
  await requestNavigate(page, { params: { range: '1h' } })
  expect.soft(await historyWrites(page), 'console-routed: history writes').toEqual(['pushState'])
  expect.soft(pathOf(page), 'console-routed: address').toBe(prefix + 'items?range=1h')
  expect.soft(await paramEvents(page), 'console-routed: events').toEqual([])
})

test('no parameter event for a view change or unchanged parameters', async ({ app }) => {
  const { page } = app
  await openItems(app)
  await hostRoute(app, 'host with basePath')
  // Parameters that clean to the current (empty) ones change nothing.
  await requestNavigate(page, { params: { cursor: 'abc', 'Bad Key': 'x' } })
  await requestNavigate(page, { params: {} })
  // A change of view with new parameters is a view selection and nothing else.
  await requestNavigate(page, { view: 'edit', params: { id: 'it-1' } })
  expect(await page.evaluate(() => (window as any).selectedEvents)).toEqual([{ id: 'edit', params: { id: 'it-1' } }])
  // The same parameters on the same view again.
  await requestNavigate(page, { params: { id: 'it-1' } })
  expect(await paramEvents(page)).toEqual([])
})

// The negative control. Proves the policy is enforced and the checks above can fail: a page that breaks the
// policy three ways must report violations, run no inline code, and be left unstyled by the inline style.
test('a page that breaks the policy is refused and the violations are seen', async ({ page }) => {
  const host = await builtConsumerHost()
  try {
    await page.addInitScript(() => {
      Object.assign(window, { violations: [] as string[] })
      document.addEventListener('securitypolicyviolation', event => (window as any).violations.push(event.violatedDirective))
    })
    const response = await page.goto(host.url + 'blocked/')
    expect(response?.headers()['content-security-policy']).toBe(policy)
    await expect.poll(() => page.evaluate(() => (window as any).violations.length)).toBeGreaterThanOrEqual(3)
    const directives = await page.evaluate(() => (window as any).violations as string[])
    expect(directives.some(name => name.startsWith('script-src'))).toBe(true)
    expect(directives.some(name => name.startsWith('style-src'))).toBe(true)
    expect(await page.evaluate(() => (window as any).inlineScriptRan)).toBeFalsy()
    expect(await page.evaluate(() => getComputedStyle(document.body).display)).not.toBe('none')
  } finally { host.close() }
})

test('a configured form preserves its draft, translates errors and recovers from renderer failure', async ({ app }) => {
  const { page, host } = app
  await page.goto(host.url + 'overview')
  await page.evaluate(() => (window as any).consumerEvidence.openLabel())
  const form = page.locator('shop-item-label')
  const field = form.getByRole('textbox', { name: 'Inventory label' })
  await expect(field).toHaveValue('Compass')
  await field.fill('X')
  await page.getByText('Refresh item', { exact: true }).click()
  await page.getByText('Check item', { exact: true }).click()
  await expect(field).toHaveAccessibleDescription(/Check the label/)
  await expect(form.getByText('Check the label', { exact: true })).toHaveCount(1)
  await expect(form.getByRole('alert')).toHaveCount(0)
  await expect(field).toHaveValue('X')
  await page.getByText('Switch item', { exact: true }).click()
  await expect(field).toHaveValue('Lamp')
  await page.getByText('Replace renderer', { exact: true }).click()
  await expect(form).toHaveAttribute('data-failed', 'item-2')
  await expect(field).toHaveValue('Lamp')
  await expect(form.locator('[slot=renderer]')).toHaveCount(0)
})

test('a form shows, hides and leaves out the values the application supplies', async ({ app }) => {
  const { page, host } = app
  await page.goto(host.url + 'overview')
  await page.evaluate(() => (window as any).consumerEvidence.openSupplied())
  const form = page.locator('vertique-form')
  const country = form.getByRole('textbox', { name: 'Country' })
  await expect(country).toHaveValue('FI')
  await expect(country).toHaveAttribute('readonly', '')
  await expect(country).toBeEditable({ editable: false })
  await country.focus()
  await expect(country).toBeFocused()
  await expect(form.getByRole('textbox', { name: 'Code' })).toHaveValue('A-1')
  await expect(form.getByRole('textbox', { name: 'Code' })).toBeEditable({ editable: false })
  await expect(form.locator('[data-display="true"]')).toHaveText('North')
  await expect(form.getByText('Tenant')).toHaveCount(0)
  await expect(form.getByText('Requester')).toHaveCount(0)
  await expect(form.getByRole('combobox', { name: /^(Country|Region|History|Address)\b/ })).toHaveCount(0)
  await expect(form.getByRole('combobox', { name: /^Street\b/ })).toHaveCount(1)
  await expect(form.getByRole('textbox', { name: 'Item 1' })).toHaveValue('Created')
  await expect(form.getByRole('button', { name: /History/ })).toHaveCount(0)
  // Containers that hold supplied values keep their shape: no absent or null choice, no row buttons.
  await expect(form.getByRole('textbox', { name: 'City' })).toHaveValue('Oulu')
  await expect(form.getByRole('button', { name: /Lines/ })).toHaveCount(0)

  const validate = () => page.evaluate(async () => (window as any).suppliedForm.form.validate())
  await form.getByRole('textbox', { name: 'Note' }).fill('Ship soon')
  await form.getByRole('textbox', { name: 'Quantity' }).fill('3')
  expect(await validate()).toEqual({
    valid: true,
    value: { tenant: 't-1', country: 'FI', region: 'North', note: 'Ship soon', history: ['Created'], address: { city: 'Oulu' }, lines: [{ code: 'A-1', qty: 3 }] }
  })

  // Only the unlocated error belongs in the summary.
  await page.evaluate(() => {
    (window as any).suppliedForm.form.issues = [
      { pointer: '/note', type: 'minLength', args: { value: 20 } },
      { type: 'required' }
    ]
  })
  await expect(form.locator('.field-error:visible')).toContainText('20 characters')
  await expect(form.getByRole('alert').getByRole('listitem')).toHaveCount(1)
  await expect(form.getByRole('alert')).not.toContainText('20 characters')

  // A server problem on the hidden tenant stays in the summary without a link, and says why.
  await page.evaluate(() => { (window as any).suppliedForm.form.issues = [{ pointer: '/tenant', type: 'required' }] })
  const summary = form.getByRole('alert')
  await expect(summary).toContainText('Tenant')
  await expect(summary).toContainText('supplied by the application')
  await expect(summary.getByRole('link')).toHaveCount(0)

  // Changing a mode re-renders and keeps what the user typed.
  await page.evaluate(() => {
    const target = (window as any).suppliedForm.form
    target.fieldModes = { ...target.fieldModes, '/country': 'editable' }
  })
  await expect(form.getByRole('combobox', { name: 'Country' })).toBeVisible()
  await expect(form.getByRole('textbox', { name: 'Note' })).toHaveValue('Ship soon')

  // A missing hidden value blocks submission from the summary.
  await page.evaluate(() => {
    const target = (window as any).suppliedForm.form
    target.values = { country: 'FI', lines: [] }
  })
  expect(await validate()).toEqual({ valid: false })
  await expect(summary).toContainText('Tenant')
  await expect(summary.getByRole('link', { name: /Tenant/ })).toHaveCount(0)

  // An application renderer cannot replace a supplied value, directly or through a parent.
  await page.evaluate(() => {
    const target = (window as any).suppliedForm
    target.form.values = { tenant: 't-1', country: 'FI', lines: [{ code: 'A-1', qty: 1 }] }
    target.form.renderer = target.renderer
  })
  await expect(form.getByText('Custom body')).toBeVisible()
  expect(await page.evaluate(() => (window as any).suppliedForm.writes)).toEqual({
    root: false, lines: false, code: false, country: true, note: true
  })
  expect(await validate()).toEqual({
    valid: true,
    value: { tenant: 't-1', country: 'SE', note: 'from renderer', lines: [{ code: 'A-1', qty: 1 }] }
  })
})

test('host limits apply to input, live changes and view requests without echoing host updates', async ({ app }) => {
  const { page } = app
  await openItems(app)
  await hostRoute(app, 'host with basePath')
  const routes = await page.evaluate(async () => {
    const shell = document.querySelector('vertique-console') as any
    shell.routeLimits = { maxParams: 2, maxValueLength: 3 }
    shell.params = { a: 'long', b: '123', c: 'ok', d: 'end' }
    await shell.updateComplete
    const container = shell.shadowRoot.querySelector('.view-root')
    const before = container.route.params
    shell.routeLimits = { maxParams: 1, maxValueLength: 2 }
    await shell.updateComplete
    return [before, container.route.params]
  })
  expect(routes).toEqual([{ b: '123', c: 'ok' }, { c: 'ok' }])
  const oversized = Object.fromEntries(Array.from({ length: 16 }, (_, i) => ['a' + i, 'long']))
  await requestNavigate(page, { params: { ...oversized, b: 'hi', c: 'ok' }, replace: true })
  expect(await paramEvents(page)).toEqual([
    { detail: { id: 'items', params: { b: 'hi' }, replace: true }, bubbles: true, composed: true }
  ])
  expect(await historyWrites(page)).toEqual([])
})

test('console-owned history uses the same limits on navigation and Back', async ({ app }) => {
  const { page } = app
  await openItems(app)
  await page.evaluate(async () => {
    const shell = document.querySelector('vertique-console') as any
    shell.routeLimits = { maxParams: 1, maxValueLength: 2 }
    await shell.updateComplete
    history.replaceState(null, '', '?a=long&b=ok&c=no')
  })
  await requestNavigate(page, { params: { a: 'x', b: 'y' } })
  expect(new URL(page.url()).search).toBe('?a=x')
  await page.goBack()
  await expect.poll(() => new URL(page.url()).search).toBe('?b=ok')
})
