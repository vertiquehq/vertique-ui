// The standalone host: it supplies the request handler, the allowed actions and the views, and nothing else.

import { createUiContext } from '@vertique/ui-core'
import { colorTokens } from '@vertique/ui-design'
import { registerConsole } from '@vertique/ui-console'
import { createRequestHandler, type Seen } from './server.js'
import { itemsView } from './items-view.js'
import { editView } from './edit-view.js'

// The mount prefix is wherever this script was served from: the host page may live under any path.
const entry = new URL(import.meta.url).pathname
const mount = entry.slice(0, entry.lastIndexOf('/assets/') + 1)
const seen: Seen[] = []
const context = createUiContext({
  request: createRequestHandler(mount + 'api/', seen),
  // An application grants exactly what the signed-in person may do. Nothing grants `items.admin`.
  capabilities: ['items.read', 'items.write'],
})

registerConsole()
const shell = document.querySelector('vertique-console')
if (shell === null) throw new Error('The host page has no console')
shell.context = context
shell.basePath = mount === '/' ? '/' : mount.slice(0, -1)
shell.userName = 'Test Person'
shell.workspace = 'Consumer'
shell.views = [
  itemsView,
  editView,
  {
    id: 'admin', label: 'Administration', requires: ['items.admin'], icon: 'settings',
    mount: () => { throw new Error('A view the caller may not use must never be mounted') }
  }
]
shell.overview = [{ id: 'items', label: 'Items', view: 'items', requires: ['items.read'], status: 'ready', count: 8, basis: 'total' }]

// Evidence for the browser specifications; the page itself never reads it.
Object.assign(window, { consumerEvidence: { seen, tokens: colorTokens, context, openLabel: async () => (await import('./bound-form.js')).open(context), openSupplied: async () => (await import('./supplied-form.js')).open(context) } })
