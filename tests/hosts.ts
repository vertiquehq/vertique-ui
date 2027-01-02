// Test hosts: a static server under a non-root URL prefix that sends one strict content security policy,
// a small JSON API behind the same prefix, and a page that deliberately breaks the policy.

import { createServer } from 'node:http'
import { readFile, readdir, mkdir, writeFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const here = dirname(fileURLToPath(import.meta.url))
export const packagesDir = resolve(here, '../packages')
export const builtHost = join(here, 'target/consumer')
export const prefix = '/apps/console/'

/** Scripts, styles and requests are limited to the page's own origin. No inline or eval exception, no nonce. */
export const policy = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-ancestors 'none'"

export interface Item { id: string; name: string; status: 'open' | 'closed'; owner: string; amount: string }

// Eight rows, in an order that is neither alphabetical nor by status, so a client that sorts or filters
// by itself shows a different order than the server's.
export const seed: readonly Item[] = [
  { id: 'it-1', name: 'Tent', status: 'open', owner: 'Ada', amount: '120.50' },
  { id: 'it-2', name: 'Anchor', status: 'closed', owner: 'Ben', amount: '9.00' },
  { id: 'it-3', name: 'Lantern', status: 'open', owner: 'Cy', amount: '35.25' },
  { id: 'it-4', name: 'Kettle', status: 'open', owner: 'Dee', amount: '18.00' },
  { id: 'it-5', name: 'Compass', status: 'closed', owner: 'Eli', amount: '42.10' },
  { id: 'it-6', name: 'Stove', status: 'open', owner: 'Fay', amount: '75.00' },
  { id: 'it-7', name: 'Bottle', status: 'closed', owner: 'Gus', amount: '12.40' },
  { id: 'it-8', name: 'Rope', status: 'open', owner: 'Hal', amount: '29.99' }
]
const PAGE = 3

const types: Record<string, string> = {
  js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', svg: 'image/svg+xml', woff2: 'font/woff2', json: 'application/json'
}

export interface Host {
  /** Origin plus the mount prefix, ending in a slash. */
  readonly url: string
  readonly origin: string
  /** Every method and path the server received, API calls included. */
  readonly log: string[]
  close(): void
}

function blockedPage(): string {
  // Everything below must be refused by the policy: an inline script, an inline style and a foreign script.
  return '<!doctype html><html lang="en"><title>Blocked</title><body>'
    + '<script>window.inlineScriptRan=true</script><style>body{display:none}</style>'
    + '<script src="http://127.0.0.1:9/foreign.js"></script></body></html>'
}

function api(url: URL, method: string, body: string, items: Item[]): { status: number; type: string; text: string } {
  const json = (status: number, value: unknown, type = 'application/json') => ({ status, type, text: JSON.stringify(value) })
  const path = url.pathname.slice('/api'.length)
  if (method === 'GET' && path === '/items') {
    let rows = items.filter(item => !url.searchParams.get('status') || item.status === url.searchParams.get('status'))
    const sort = url.searchParams.get('sort')
    if (sort) {
      const [column, direction] = sort.split(':')
      if (!['name', 'amount'].includes(column ?? '')) return json(400, { code: 'INVALID_SORT' }, 'application/problem+json')
      const key = column as 'name' | 'amount'
      rows = [...rows].sort((a, b) => (key === 'amount' ? Number(a.amount) - Number(b.amount) : a.name.localeCompare(b.name)) * (direction === 'desc' ? -1 : 1))
    }
    const start = Number(Buffer.from(url.searchParams.get('cursor') ?? 'MA==', 'base64').toString())
    if (!Number.isInteger(start) || start < 0) return json(400, { code: 'INVALID_CURSOR' }, 'application/problem+json')
    const page = rows.slice(start, start + PAGE)
    const next = start + PAGE
    return json(200, next < rows.length ? { items: page, nextCursor: Buffer.from(String(next)).toString('base64') } : { items: page })
  }
  const one = /^\/items\/([^/]+)$/.exec(path)
  if (one) {
    const item = items.find(candidate => candidate.id === decodeURIComponent(one[1]!))
    if (!item) return json(404, { code: 'NOT_FOUND' }, 'application/problem+json')
    if (method === 'GET') return json(200, item)
    if (method === 'POST') {
      const value = JSON.parse(body) as Partial<Item>
      // A rule only the server knows: another row already has this name.
      if (items.some(other => other.id !== item.id && other.name === value.name)) {
        return json(422, { code: 'VALIDATION_FAILED', errors: [{ location: 'body', pointer: '/name', type: 'duplicate' }] }, 'application/problem+json')
      }
      Object.assign(item, { name: value.name, status: value.status ?? item.status, amount: value.amount })
      return json(200, item)
    }
  }
  return json(404, { code: 'NOT_FOUND' }, 'application/problem+json')
}

/**
 * Serves a directory of built files, or a map of assets, under `prefix`. Any path without a file
 * extension falls back to the index page, as a single-page host would.
 */
export async function serve(options: {
  files: (relative: string) => string | undefined
  page?: string
  withApi?: boolean
  headers?: Record<string, string>
  redirect?: (pathname: string) => string | undefined
}): Promise<Host> {
  const log: string[] = []
  const items = seed.map(item => ({ ...item }))
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    log.push(`${req.method} ${url.pathname}${url.search}`)
    res.setHeader('Content-Security-Policy', policy)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    for (const [name, value] of Object.entries(options.headers ?? {})) res.setHeader(name, value)
    if (!url.pathname.startsWith(prefix)) { res.writeHead(404).end(); return }
    const relative = url.pathname.slice(prefix.length)
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks).toString()
    try {
      const location = options.redirect?.(url.pathname)
      if (location) { res.writeHead(302, { Location: location }).end(); return }
      if (relative === 'blocked/') { res.setHeader('Content-Type', types['html']!); res.end(blockedPage()); return }
      if (options.withApi && relative.startsWith('api/')) {
        const answer = api(new URL('/' + relative + url.search, 'http://localhost'), req.method ?? 'GET', body, items)
        res.writeHead(answer.status, { 'Content-Type': answer.type }).end(answer.text)
        return
      }
      if (!/^[\w./-]*$/.test(relative) || relative.includes('..')) { res.writeHead(404).end(); return }
      const hasExtension = /\.[a-z0-9]+$/.test(relative)
      const file = hasExtension ? options.files(relative) : options.page
      if (!file || !existsSync(file)) { res.writeHead(404).end(); return }
      const extension = hasExtension ? relative.split('.').pop()! : 'html'
      res.setHeader('Content-Type', types[extension] ?? 'application/octet-stream')
      res.end(await readFile(file))
    } catch { res.writeHead(500).end() }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('The host has no address')
  const origin = 'http://127.0.0.1:' + address.port
  return { url: origin + prefix, origin, log, close: () => { server.close(); server.closeAllConnections() } }
}

export const frameworks = ['plain', 'react', 'vue', 'angular', 'svelte'] as const

/** The built npm-style consumer. Fails clearly when it has not been built. */
export async function builtConsumerHost(kind: 'console' | 'native' | typeof frameworks[number] = 'console'): Promise<Host> {
  const directory = kind === 'console' ? builtHost
    : kind === 'native' ? join(here, 'target/native')
    : join(here, 'target/frameworks', kind)
  const page = join(directory, 'index.html')
  if (!existsSync(page)) throw new Error('Run `node tests/consumer.mjs` first: ' + page + ' is missing')
  return serve({ files: relative => join(directory, relative), page, withApi: true })
}

/**
 * The classpath channel without a JVM: the same files a Java archive carries under its resource path,
 * served the way a Java host serves them, `<prefix>vertique-ui/<package>/<file>`, plus an external host
 * script that imports them by relative URL.
 */
export const classpathPackages = ['core', 'design', 'components', 'table', 'time', 'forms', 'console'] as const
export const classpathRoot = (slug: string) => join(packagesDir, `vertique-ui-${slug}`, 'dist-java/META-INF/vertique-ui', `ui-${slug}`)

/**
 * The same host script for both archive-like channels. It finds the packages through the assets meta tag
 * (`<base>ui-<name>/<file>`), links the theme and mounts a console with one view that holds a table and a form.
 */
export const rowsHostScript = (basePath: string) => `
const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
const load = (slug) => import(assets + 'ui-' + slug + '/index.js')
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = assets + 'ui-design/theme.css'
document.head.append(link)
document.documentElement.classList.add('vq-design')
const [{ createUiContext, defineView }, { registerConsole }] = await Promise.all([load('core'), load('console')])
const context = createUiContext({
  request: async () => ({ status: 200, text: '{}', contentType: 'application/json' }),
  capabilities: ['rows.read']
})
const rows = defineView({
  id: 'rows', label: 'Rows', requires: ['rows.read'],
  async mount(container, ctx, signal) {
    const [{ registerTable }, { registerForm }] = await Promise.all([load('table'), load('forms')])
    if (signal.aborted) return () => {}
    registerTable(); registerForm()
    const table = document.createElement('vertique-table')
    table.caption = 'Rows'
    table.columns = [{ id: 'name', label: 'Name', alwaysShown: true }, { id: 'kind', label: 'Kind' }]
    table.rows = [{ id: 'a', name: 'Alpha', kind: 'one' }, { id: 'b', name: 'Beta', kind: 'two' }]
    const form = document.createElement('vertique-form')
    form.context = ctx
    form.schema = { type: 'object', required: ['label'], additionalProperties: false, properties: { label: { type: 'string', title: 'Label' } } }
    container.replaceChildren(table, form)
    return () => { table.remove(); form.remove() }
  }
})
registerConsole()
const shell = document.createElement('vertique-console')
shell.context = context
shell.basePath = ${JSON.stringify(basePath)}
shell.views = [rows]
document.body.append(shell)
`

export async function classpathHost(hostScript: string, redirect?: (pathname: string) => string | undefined): Promise<Host> {
  const page = join(here, 'target/classpath-page.html')
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Classpath</title>'
    + `<meta name="vertique-ui-assets" content="${prefix}vertique-ui/"></head><body>`
    + '<script type="module" src="./host.js"></script></body></html>'
  await mkdir(dirname(page), { recursive: true })
  await writeFile(page, html)
  await writeFile(join(here, 'target/classpath-host.js'), hostScript)
  return serve({
    page, redirect,
    files: relative => {
      if (relative === 'host.js') return join(here, 'target/classpath-host.js')
      const match = /^vertique-ui\/ui-([a-z0-9]+)\/([\w.-]+)$/.exec(relative)
      return match ? join(classpathRoot(match[1]!), match[2]!) : undefined
    }
  })
}

/** The built archive of a package, if the Java build has run: `target/vertique-ui-<name>-<version>.jar`. */
export async function archiveOf(slug: string): Promise<string | undefined> {
  const target = join(packagesDir, `vertique-ui-${slug}`, 'target')
  if (!existsSync(target)) return undefined
  const found = (await readdir(target)).filter(name => new RegExp(`^vertique-ui-${slug}-\\d[\\w.]*\\.jar$`).test(name))
  return found.length === 1 ? join(target, found[0]!) : undefined
}

/**
 * Starts the Java archive host: the real jars on a class path, mounted at the prefix, with the same policy.
 * Missing build outputs are an error so CI cannot silently drop a channel.
 */
export async function javaHost(hostScript: string, withI18n: boolean | 'combined' = false): Promise<Host> {
  const packs = withI18n === 'combined' ? [...classpathPackages, 'i18n'] : withI18n ? ['core', 'i18n'] : classpathPackages
  const jars: string[] = []
  for (const slug of packs) {
    const jar = await archiveOf(slug)
    if (!jar) throw Error(`Build the ui-${slug} archive before running browser tests`)
    jars.push(jar)
  }
  const tests = (await readdir(join(packagesDir, 'vertique-ui-core/target'))).find(name => /-tests\.jar$/.test(name))
  if (!tests) throw Error('Missing core test archive with the loopback host')
  jars.push(join(packagesDir, 'vertique-ui-core/target', tests))
  const script = join(here, 'target', 'java-host-' + randomUUID() + '.js')
  await mkdir(dirname(script), { recursive: true })
  await writeFile(script, hostScript)
  const child = spawn('java', ['-cp', jars.join(delimiter), 'dev.vertique.ui.UiFixtureServer',
    '--packs', packs.map(name => 'ui-' + name).join(','), '--prefix', prefix, '--bootstrap', script, '--csp', policy],
    { stdio: ['ignore', 'pipe', 'inherit'] })
  const timer = setTimeout(() => child.kill(), 15000)
  child.on('error', () => clearTimeout(timer))
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      if (!line.startsWith('READY ')) continue
      const url = line.substring(6).trim()
      return { url, origin: new URL(url).origin, log: [], close: () => { child.kill() } }
    }
  } finally { clearTimeout(timer); await unlink(script) }
  child.kill()
  throw Error('Java host exited without a URL')
}
