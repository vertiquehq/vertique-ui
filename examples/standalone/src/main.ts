// The application: the only file that knows the shop, the person and the page.
//
// A Vertique application is four decisions, all made here:
//   1. how requests reach the API        -> the `request` handler (here: an in-memory shop)
//   2. what this person may do           -> `capabilities` (the server checks again)
//   3. which views exist                 -> `views`, built-in or your own `defineView` values
//   4. how the address maps to a view    -> a router (here: the location hash)

import '@vertique/ui-design/theme.css'
import './page.css'
import './theme-ember.css'
import { createUiContext } from '@vertique/ui-core'
import { createLocaleContext } from '@vertique/ui-i18n'
import type { DisposableLocaleContext, UiContext } from '@vertique/ui-core'
import { registerConsole } from '@vertique/ui-console'
import type { ConsoleElement, ConsoleOverviewCard } from '@vertique/ui-console'
import { createShopServer, ROLES, SHOP } from './shop.js'
import type { ReturnPage, Role } from './shop.js'
import { returnsView } from './returns.js'
import { openReturnView } from './open-return.js'
import type { ReturnSelectedDetail } from './returns-element.js'

const app = document.querySelector<HTMLElement>('#app')
if (app === null) throw new Error('index.html has no #app')

const state = { role: 'manager' as Role, brand: 'vertique', mode: 'system', language: 'en' }

// 1. The request handler. A real application adds its credentials here and calls its own API.
const server = createShopServer({ actions: () => new Set(ROLES[state.role]), latencyMs: 250 })

const LANGUAGES: Readonly<Record<string, { languages: string[]; formatLocale: string }>> = {
  en: { languages: ['en'], formatLocale: 'en-GB' },
  fi: { languages: ['fi-FI', 'en'], formatLocale: 'fi-FI' },
  ar: { languages: ['ar', 'en'], formatLocale: 'ar-EG' }
}
// No catalogue loader is given: every message falls back to its English source text, while numbers,
// dates and direction follow the chosen language.
const locale: DisposableLocaleContext = createLocaleContext({ ...LANGUAGES['en']!, timeZone: 'UTC' })

let context: UiContext
let sessionEnded: HTMLElement | undefined

function newContext(): UiContext {
  // 2. The capabilities are the actions this person holds, already intersected with the installed routes.
  return createUiContext({
    request: server.request,
    capabilities: ROLES[state.role],
    locale,
    onSessionExpired: () => showSessionEnded()
  })
}

registerConsole()
const shell: ConsoleElement = document.createElement('vertique-console')
const brand = document.createElement('span')
brand.slot = 'brand'
brand.textContent = 'Returns desk'
shell.append(brand)
// 3. The views. The console lists, searches and mounts only those the context permits.
shell.views = [returnsView, openReturnView]
shell.workspace = 'Shop'
shell.userName = 'Sam Rivera'
shell.linkFor = (id) => `#/${encodeURIComponent(id)}`
shell.commands = [
  { id: 'reset', label: 'Reset the demo data', group: 'Demo', run: () => { server.reset(); void refreshOverview() } }
]

function controls(): HTMLElement {
  const bar = document.createElement('div')
  bar.slot = 'tools'
  bar.className = 'host-controls'
  const select = (label: string, key: keyof typeof state, options: readonly [string, string][], apply: () => void): HTMLLabelElement => {
    const wrapper = document.createElement('label')
    wrapper.append(`${label} `)
    const element = document.createElement('select')
    for (const [value, text] of options) element.append(new Option(text, value, false, state[key] === value))
    element.addEventListener('change', () => { (state[key] as string) = element.value; apply() })
    wrapper.append(element)
    return wrapper
  }
  bar.append(
    select('Role', 'role', [['manager', 'Manager (can approve)'], ['clerk', 'Clerk (read and create)']], switchRole),
    select('Theme', 'brand', [['vertique', 'Vertique'], ['ember', 'Ember']], applyAppearance),
    select('Mode', 'mode', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], applyAppearance),
    select('Language', 'language', [['en', 'English'], ['fi', 'Suomi (formats)'], ['ar', 'العربية (formats, RTL)']], () => {
      void locale.update(LANGUAGES[state.language] ?? LANGUAGES['en']!)
    })
  )
  return bar
}
shell.append(controls())

function applyAppearance(): void {
  app!.dataset['brand'] = state.brand
  if (state.mode === 'system') delete app!.dataset['theme']
  else app!.dataset['theme'] = state.mode
}

/** A different person means a different context: every mounted view is released and mounted again. */
function switchRole(): void {
  const previous = context
  context = newContext()
  shell.context = context
  previous.dispose()
  void refreshOverview()
}

function showSessionEnded(): void {
  if (sessionEnded !== undefined) return
  sessionEnded = document.createElement('p')
  sessionEnded.className = 'session-ended'
  sessionEnded.setAttribute('role', 'alert')
  sessionEnded.append('Your session ended. ')
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Sign in again'
  button.addEventListener('click', () => { sessionEnded?.remove(); sessionEnded = undefined; switchRole() })
  sessionEnded.append(button)
  app!.prepend(sessionEnded)
}

// The overview shows what the host chooses to show. The console fetches nothing for it.
async function refreshOverview(): Promise<void> {
  const card: ConsoleOverviewCard = { id: 'returns', label: 'Returns', view: 'returns', requires: [SHOP.read], status: 'loading' }
  shell.overview = [card]
  const read = context
  const result = await read.transport.read<ReturnPage>({ operation: SHOP.read, method: 'GET', path: '/shop/returns' })
  if (read !== context) return
  shell.overview = [result.kind === 'ok'
    ? { ...card, status: 'ready', count: result.data.items.length, basis: 'loaded', more: result.data.nextCursor !== undefined, asOf: new Date(), refreshable: true }
    : { ...card, status: 'unavailable', refreshable: true }]
}
shell.addEventListener('vertique-overview-refresh', () => void refreshOverview())

// 4. The router. The console reports intent; the host decides what the address becomes.
function route(): { view: string | undefined; params: Record<string, string> } {
  const url = new URL(location.hash.slice(1) || '/', 'http://app.invalid')
  const view = decodeURIComponent(url.pathname.slice(1))
  return { view: view === '' ? undefined : view, params: Object.fromEntries(url.searchParams) }
}

function apply(): void {
  const { view, params } = route()
  shell.activeView = view
  shell.params = params
}

function go(view: string, params: Readonly<Record<string, string>> = {}): void {
  const search = new URLSearchParams(params).toString()
  history.pushState(null, '', `#/${encodeURIComponent(view)}${search === '' ? '' : `?${search}`}`)
  apply()
}

shell.addEventListener('vertique-view-selected', (event) => {
  const detail = (event as CustomEvent<{ id: string; params?: Record<string, string> }>).detail
  go(detail.id, detail.params ?? {})
})
// A selection inside Returns raises one small event. Putting it in the address is the host's decision.
shell.addEventListener('shop-return-selected', (event) => {
  const { returnId } = (event as CustomEvent<ReturnSelectedDetail>).detail
  go('returns', returnId === null ? {} : { id: returnId })
})
window.addEventListener('popstate', apply)

context = newContext()
shell.context = context
applyAppearance()
apply()
app.append(shell)
void refreshOverview()
