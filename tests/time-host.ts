import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { AxeBuilder } from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { classpathHost, classpathRoot, prefix, rowsHostScript } from './hosts.js'

// The optional host provider is a separate module, never a dependency of the tested packs.
export async function provider() {
  const { build } = await import('vite')
  const entry = fileURLToPath(import.meta.resolve('temporal-polyfill/implementation'))
  const result = await build({
    configFile: false, logLevel: 'silent', build: { write: false, lib: { entry, formats: ['es'] } }
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!bundle || !('output' in bundle)) throw Error('Expected the Temporal module')
  return bundle.output[0].code
}

// Follow the literal dynamic import in the pack. Other hashed chunks may load at startup.
export async function calendarURL(url: string) {
  const directory = classpathRoot('time')
  for (const file of await readdir(directory)) {
    if (!file.endsWith('.js')) continue
    const source = await readFile(join(directory, file), 'utf8')
    const chunk = source.match(/import\(\s*['"](\.\/[^'"]+\.js)['"]\s*\)/)?.[1]
    if (chunk) return new URL(chunk, url + 'vertique-ui/ui-time/').href
  }
  throw Error('Missing calendar import in the time pack')
}

export async function timeHost(page: Page, script: string, maskNative = false) {
  const redirects = new Map<string, string>()
  // Parallel classpath suites share one bootstrap on disk. Route the per-page fixture independently.
  const host = await classpathHost(rowsHostScript(prefix.slice(0, -1)), path => redirects.get(path))
  const errors: string[] = []
  const requests: string[] = []
  let bundle: Promise<string> | undefined
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => requests.push(request.url()))
  try {
    if (maskNative) await page.addInitScript(() => Object.defineProperty(globalThis, 'Temporal', { value: undefined }))
    await page.route(host.url + 'host.js', route => route.fulfill({ contentType: 'text/javascript', body: script }))
    await page.route(url => url.origin === host.origin && url.pathname === prefix + 'temporal.js', async route => {
      await route.fulfill({ contentType: 'text/javascript', body: await (bundle ??= provider()) })
    })
  } catch (error) {
    host.close()
    throw error
  }
  return {
    url: host.url, requests, redirects,
    close() {
      host.close()
      expect(errors).toEqual([])
    }
  }
}

export async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa']).analyze()
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target)])).toEqual([])
}
