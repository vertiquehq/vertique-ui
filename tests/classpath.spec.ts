import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { archiveOf, classpathHost, classpathPackages, classpathRoot, javaHost, policy, prefix, rowsHostScript } from './hosts.js'

// The classpath channel. The first group checks the built asset folders and serves them from Node under the
// prefix, the way a Java host serves resources. The last group runs the real archives behind a Java process
// and fails if the archives or Java runtime are missing.

const manifest = async (slug: string): Promise<Map<string, string>> => {
  const path = join(classpathRoot(slug), 'manifest.properties')
  if (!existsSync(path)) throw new Error('Build the foundation first: ' + path + ' is missing')
  return new Map((await readFile(path, 'utf8')).split('\n').filter(Boolean).map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)] as const))
}

test('every package lists its assets with a matching digest, one pinned version and its requirements', async () => {
  const versions = new Set<string>()
  for (const slug of classpathPackages) {
    const entries = await manifest(slug)
    expect(entries.get('name')).toBe('ui-' + slug)
    versions.add(entries.get('version')!)
    const listed = [...entries.keys()].filter(key => key.startsWith('sha256.')).map(key => key.slice('sha256.'.length)).sort()
    const present = (await readdir(classpathRoot(slug))).filter(file => file !== 'manifest.properties').sort()
    expect(present, slug + ' assets').toEqual(listed)
    for (const file of listed) {
      const digest = createHash('sha256').update(await readFile(join(classpathRoot(slug), file))).digest('hex')
      expect(entries.get('sha256.' + file), slug + '/' + file).toBe(digest)
    }
    for (const required of (entries.get('requires') ?? '').split(',').filter(Boolean)) {
      expect(classpathPackages.map(name => 'ui-' + name), slug + ' requires').toContain(required)
    }
  }
  expect([...versions]).toHaveLength(1)
})

test('shipped modules link only by relative path inside the package set', async () => {
  for (const slug of classpathPackages) {
    for (const file of (await readdir(classpathRoot(slug))).filter(name => name.endsWith('.js'))) {
      const source = await readFile(join(classpathRoot(slug), file), 'utf8')
      const targets = [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\1/g)].map(match => match[2]!)
      for (const target of targets) {
        expect(target, slug + '/' + file).toMatch(/^\.{1,2}\//)
        // `../ui-<other>/<file>` is a sibling package folder in the merged resource tree.
        const sibling = /^\.\.\/ui-([a-z]+)\/([\w.-]+)$/.exec(target)
        const resolved = sibling ? join(classpathRoot(sibling[1]!), sibling[2]!) : join(classpathRoot(slug), target)
        expect(existsSync(resolved), slug + '/' + file + ' -> ' + target).toBe(true)
      }
    }
  }
})

test('a page loads the classpath assets at a prefix under the strict policy with one runtime', async ({ page }) => {
  const host = await classpathHost(rowsHostScript(prefix.slice(0, -1)))
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('request', request => requests.push(request.url()))
  await page.addInitScript(() => {
    Object.assign(window, { violations: [] as string[] })
    document.addEventListener('securitypolicyviolation', event => (window as any).violations.push(event.violatedDirective))
  })
  try {
    const response = await page.goto(host.url)
    expect(response?.headers()['content-security-policy']).toBe(policy)
    await expect(page.getByRole('table', { name: 'Rows' }).getByRole('rowheader')).toHaveText(['Alpha', 'Beta'])
    await expect(page.getByRole('textbox', { name: 'Label' })).toBeVisible()
    expect(errors).toEqual([])
    expect(await page.evaluate(() => (window as any).violations)).toEqual([])
    expect(await page.evaluate(() => (window as any).litElementVersions?.length)).toBe(1)
    expect(requests.filter(url => !url.startsWith(host.url))).toEqual([])
    // Every module came from one package folder under the prefix: the runtime is linked, not copied.
    const modules = requests.filter(url => url.endsWith('.js') && url.includes('/vertique-ui/'))
    expect(modules.length).toBeGreaterThan(0)
    expect(modules.every(url => url.startsWith(host.url + 'vertique-ui/ui-'))).toBe(true)
    // The theme sheet reaches the document from the design package and paints it.
    expect(requests).toContain(host.url + 'vertique-ui/ui-design/theme.css')
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  } finally { host.close() }
})

test('each archive carries exactly the built assets, byte for byte', async () => {
  for (const slug of classpathPackages) {
    const jar = await archiveOf(slug)
    if (!jar) throw Error(`Build the ui-${slug} archive before running browser tests`)
    const root = `META-INF/vertique-ui/ui-${slug}/`
    const entries = execFileSync('unzip', ['-Z1', jar], { encoding: 'utf8' }).split('\n').filter(name => name.startsWith(root) && !name.endsWith('/')).map(name => name.slice(root.length)).sort()
    expect(entries, slug + ' archive entries').toEqual((await readdir(classpathRoot(slug))).sort())
    for (const file of entries) {
      const inside = execFileSync('unzip', ['-p', jar, root + file], { maxBuffer: 64 * 1024 * 1024 })
      expect(inside.equals(await readFile(join(classpathRoot(slug), file))), slug + '/' + file).toBe(true)
    }
  }
})

test('the Java host serves the archives at a prefix under the strict policy, and refuses a page that breaks it', async ({ page }) => {
  const host = await javaHost(rowsHostScript(prefix.slice(0, -1)))
  const errors: string[] = []
  const requests: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('request', request => requests.push(request.url()))
  await page.addInitScript(() => {
    Object.assign(window, { violations: [] as string[] })
    document.addEventListener('securitypolicyviolation', event => (window as any).violations.push(event.violatedDirective))
  })
  try {
    const response = await page.goto(host.url)
    expect(response?.headers()['content-security-policy']).toBe(policy)
    await expect(page.getByRole('table', { name: 'Rows' }).getByRole('rowheader')).toHaveText(['Alpha', 'Beta'])
    await expect(page.getByRole('textbox', { name: 'Label' })).toBeVisible()
    expect(errors).toEqual([])
    expect(await page.evaluate(() => (window as any).violations)).toEqual([])
    expect(await page.evaluate(() => (window as any).litElementVersions?.length)).toBe(1)
    expect(requests.filter(url => !url.startsWith(host.origin + prefix))).toEqual([])

    // The page that breaks the policy: reports violations and runs nothing inline.
    await page.goto(host.url + 'blocked/')
    await expect.poll(() => page.evaluate(() => (window as any).violations.length)).toBeGreaterThan(0)
    expect(await page.evaluate(() => (window as any).inlineScriptRan)).toBeFalsy()
  } finally { host.close() }
})

test('the optional Java pack formats translated ICU under the same policy with only core', async ({ page }) => {
  const host = await javaHost(`
    const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
    const { createLocaleContext } = await import(assets + 'ui-i18n/index.js')
    const locale = createLocaleContext({
      languages: ['fi'],
      overrides: { fi: { 'shop.rows': '{count, plural, one {# rivi} other {# riviä}}' } }
    })
    document.body.textContent = locale.formatMessage({id: 'shop.rows', defaultMessage: 'Rows: {count}'}, {count: 2})
    locale.dispose()
  `, true)
  try {
    const response = await page.goto(host.url)
    expect(response?.headers()['content-security-policy']).toBe(policy)
    await expect(page.locator('body')).toHaveText('2 riviä')
  } finally { host.close() }
})
