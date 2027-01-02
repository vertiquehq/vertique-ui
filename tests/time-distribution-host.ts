import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, type Page } from '@playwright/test'
import { archiveOf, here, javaHost, policy, serve } from './hosts.js'
import { provider } from './time-host.js'

export type Channel = 'npm' | 'Java'
type Loader = 'native' | 'fallback' | 'absent' | 'throw' | 'reject' | 'incompatible'

const application = `
const mode = new URLSearchParams(location.search).get('loader')
const tags = ['vertique-form', 'vertique-date-field', 'vertique-date-time-field', 'vertique-time-range-picker', 'vertique-calendar']
if (tags.some(tag => customElements.get(tag))) throw Error('Import registered elements')
forms.registerForm()
time.registerDateField()
time.registerDateTimeField()
time.registerTimeRangePicker()
if (customElements.get('vertique-calendar')) throw Error('Registered the calendar eagerly')

window.hosts = {}
const now = () => '2027-01-02T12:00:00.123456Z'
async function mount(id) {
  const locale = i18n.createLocaleContext({ languages: ['en'], timeZone: 'America/New_York' })
  const host = window.hosts[id] = { calls: 0, locale, requests: [], submissions: [] }
  function fallback() {
    host.calls++
    if (mode === 'throw' || mode === 'native') throw Error('Private loader details')
    if (mode === 'reject') return Promise.reject(Error('Private loader details'))
    if (mode === 'incompatible') return Promise.resolve({})
    const url = new URL('temporal.js?' + id, location.href)
    return import(/* @vite-ignore */ url.href).then(module => module.Temporal)
  }
  const service = await range.createTimeService(mode === 'absent' ? {} : { fallback }).catch(error => {
    host.failure = error.name
    return range.timeFor(locale)
  })
  host.service = service
  const context = core.createUiContext({
    capabilities: [], locale: service.withLocale(locale),
    request: async () => { throw Error('Unexpected request') }
  })
  const section = document.createElement('section')
  section.id = id
  section.innerHTML = '<vertique-form></vertique-form><button>Save</button>' +
    '<form><vertique-date-field></vertique-date-field><vertique-date-time-field></vertique-date-time-field>' +
    '<input aria-label="Note" name="note"></form><vertique-time-range-picker></vertique-time-range-picker>'
  const generated = section.querySelector('vertique-form')
  Object.assign(generated, {
    context, values: { day: '2027-01-02', at: '2027-01-01T10:30:00Z' },
    schema: { type: 'object', required: ['day', 'at'], properties: {
      day: { type: 'string', title: 'Due date', format: 'date' },
      at: { type: 'string', title: 'Start time', format: 'date-time' }
    } }
  })
  section.querySelector('button').onclick = () => {
    host.validation = generated.validate().then(result => {
      if (result.valid) host.submissions.push(result.value)
    })
  }
  Object.assign(section.querySelector('vertique-date-field'), {
    context, label: 'Arrival', name: 'arrival', value: '2027-01-02'
  })
  Object.assign(section.querySelector('vertique-date-time-field'), {
    context, label: 'Departure', name: 'departure', value: '2027-01-02T12:00:00Z'
  })
  const picker = section.querySelector('vertique-time-range-picker')
  Object.assign(picker, {
    context, now, fields: [{ key: 'created', label: 'Created', from: 'from', before: 'before' }],
    timeZones: ['America/New_York', 'UTC'], anyTime: true, defaultPreset: '7d',
    fixedBounds: mode === 'absent' ? { created: { before: '2027-01-02T11:00:00Z' } } : undefined
  })
  picker.addEventListener('vertique-time-range-change', event => {
    Object.assign(picker, event.detail)
    host.requests.push(event.detail.resolvedRange)
  })
  window.addEventListener('pagehide', () => { section.remove(); context.dispose(); locale.dispose() }, { once: true })
  document.body.append(section)
}
await mount('first')
if (mode === 'fallback') await mount('second')
document.body.dataset.ready = 'true'
`

const javaImports = `
const assets = document.querySelector('meta[name="vertique-ui-assets"]').content
const link = document.createElement('link')
link.rel = 'stylesheet'
link.href = assets + 'ui-design/theme.css'
document.head.append(link)
const load = (name, entry = 'index') => import(assets + 'ui-' + name + '/' + entry + '.js')
const [core, i18n, time, range, forms] = await Promise.all([
  load('core'), load('i18n'), load('time'), load('time', 'range'), load('forms')
])
`

const npmImports = `
import '@vertique/ui-design/theme.css'
import * as core from '@vertique/ui-core'
import * as i18n from '@vertique/ui-i18n'
import * as time from '@vertique/ui-time'
import * as range from '@vertique/ui-time/range'
import * as forms from '@vertique/ui-forms'
`

// A clean application with no workspace aliases. Only Lit comes from the workspace install.
async function npmHost(root: string) {
  const { build } = await import('vite')
  const { version } = JSON.parse(await readFile(join(here, '../package.json'), 'utf8'))
  for (const slug of ['core', 'design', 'components', 'i18n', 'time', 'forms']) {
    const folder = join(root, 'node_modules/@vertique', 'ui-' + slug)
    const archive = join(here, 'target/tarballs', `vertique-ui-${slug}-${version}.tgz`)
    await mkdir(folder, { recursive: true })
    execFileSync('/usr/bin/tar', ['-xzf', archive, '--strip-components', '1', '-C', folder])
  }
  await symlink(join(here, '../node_modules/lit'), join(root, 'node_modules/lit'), 'dir')
  await writeFile(join(root, 'index.html'), '<!doctype html><html lang="en"><title>Time</title><body><script type="module" src="./app.js"></script></body></html>')
  await writeFile(join(root, 'app.js'), npmImports + application)
  const result = await build({
    root, configFile: false, logLevel: 'silent', base: './',
    build: { target: 'es2022', modulePreload: { polyfill: false } }
  })
  const bundle = Array.isArray(result) ? result[0] : result
  if (!bundle || !('output' in bundle)) throw Error('Missing npm application')
  const calendar = bundle.output.find(file => file.type === 'chunk' && file.isDynamicEntry &&
    file.facadeModuleId?.includes('/@vertique/ui-time/'))
  if (!calendar) throw Error('Missing lazy calendar in npm application')
  const files = (path: string) => join(root, 'dist', path)
  return { host: await serve({ files, page: files('index.html') }), calendar: calendar.fileName }
}

async function jarHost() {
  const jar = await archiveOf('time')
  if (!jar) throw Error('Missing time JAR')
  const source = execFileSync('/usr/bin/unzip', ['-p', jar, 'META-INF/vertique-ui/ui-time/index.js'], { encoding: 'utf8' })
  const calendar = source.match(/import\(\s*['"]\.\/([^'"]+\.js)['"]\s*\)/)?.[1]
  if (!calendar) throw Error('Missing lazy calendar in time JAR')
  return { host: await javaHost(javaImports + application, 'combined'), calendar }
}

export async function packedHost(page: Page, channel: Channel, loader: Loader,
  run: (downloads: string[], calendar: string) => Promise<void>, incomplete = false) {
  const root = await mkdtemp(join(tmpdir(), 'time-consumer-'))
  try {
    const { host, calendar } = channel === 'npm' ? await npmHost(root) : await jarHost()
    const errors: string[] = []
    const downloads: string[] = []
    const onError = (error: Error) => errors.push(error.message)
    const onRequest = (request: { url(): string }) => downloads.push(request.url())
    page.on('pageerror', onError)
    page.on('request', onRequest)
    try {
      await page.addInitScript(({ mask, incomplete }) => {
        if (mask) Object.defineProperty(globalThis, 'Temporal', { value: incomplete ? { Instant: {} } : undefined })
        ;(window as any).violations = []
        document.addEventListener('securitypolicyviolation', event => (window as any).violations.push(event.violatedDirective))
      }, { mask: loader !== 'native', incomplete })
      let module: Promise<string> | undefined
      await page.route(host.url + 'temporal.js*', async route => {
        await route.fulfill({ contentType: 'text/javascript', body: await (module ??= provider()) })
      })
      const response = await page.goto(host.url + '?loader=' + loader)
      expect(response?.headers()['content-security-policy']).toBe(policy)
      await expect(page.locator('body'), errors.join('\n')).toHaveAttribute('data-ready', 'true')
      expect(downloads.filter(url => url.endsWith('/' + calendar))).toEqual([])
      await run(downloads, calendar)
      expect(downloads.filter(url => url.includes('/temporal.js'))).toEqual(loader === 'fallback'
        ? [host.url + 'temporal.js?first', host.url + 'temporal.js?second'] : [])
      expect(await page.evaluate(() => (window as any).violations)).toEqual([])
      expect(errors).toEqual([])
    } finally {
      page.off('pageerror', onError)
      page.off('request', onRequest)
      host.close()
    }
  } finally { await rm(root, { recursive: true, force: true }) }
}
