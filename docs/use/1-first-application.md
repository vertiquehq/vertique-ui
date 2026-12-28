# Use 1 · Your first application

**Goal:** a page with a navigation shell, a table, a form and one view of your own, in your colours, with your own transport.

**You need:** Node 24.15 or later and pnpm. The finished result is the [standalone example](../../examples/standalone/README.md):
open its files next to this page.

```bash
pnpm install
pnpm build            # compile the runtime packages and test helpers
pnpm --filter @vertique/example dev     # http://localhost:5173
```

An application makes four decisions. All of them live in one file, [`src/main.ts`](../../examples/standalone/src/main.ts).

| # | Decision | In the example |
| --- | --- | --- |
| 1 | How requests reach your API | `request: server.request`, an in-memory shop. You write a function from a raw request to a raw response |
| 2 | What this person may do | `capabilities: ROLES[role]` |
| 3 | Which views exist | `shell.views = [returnsView, openReturnView]` |
| 4 | How the address maps to a view | the location hash, read and written by the host |

## 1 · Use the local packages

The example already links the workspace packages. Until registry publication, use the local archives for an external project.

```bash
pnpm pack:foundation    # from the repository root, writes the archives to target/npm
```

In a separate project, run `npm install /absolute/path/to/vertique-ui/target/npm/vertique-ui-{core,components,design,forms,table,console}-*.tgz` to install all six together. Importing a package registers nothing.

## 2 · Load the theme

```ts
import '@vertique/ui-design/theme.css'
```

The elements work without it: each carries its own defaults. The stylesheet is for **your** content. A container with the
`vq-design` class gets the resolved tokens, so native controls and text match the elements. See [Theme and brand](5-theme-and-brand.md).

## 3 · Write the request handler

This is the single place credentials, the API origin and tracing are added. The packages never see a token.

```ts
import type { RequestHandler } from '@vertique/ui-core/transport'

const request: RequestHandler = async (raw) => {
  const response = await fetch(`/api${raw.path}`, {
    method: raw.method,
    body: raw.body,
    headers: { ...raw.headers, authorization: `Bearer ${await currentToken()}` },
    signal: raw.signal instanceof AbortSignal ? raw.signal : undefined
  })
  return { status: response.status, text: await response.text(), contentType: response.headers.get('content-type') ?? undefined }
}
```

`raw.path` is origin-relative and already encoded. A request that carries `authorization`, `cookie` or `origin` headers is refused
before it reaches you, so credentials always come from this function.

## 4 · Create the context

```ts
import { createUiContext } from '@vertique/ui-core'

const context = createUiContext({
  request,
  capabilities: ['shop.returns.read', 'shop.returns.create'],
  onSessionExpired: () => showSignIn()
})
```

`capabilities` is a list of exact strings. `context.can(action)` is the only permission check an element makes, and the
server decides again on every request: see [the shop](../../examples/standalone/src/shop.ts), which refuses a clerk's
approval with HTTP 403 even if a button were forced.

## 5 · Mount the console

```ts
import { registerConsole } from '@vertique/ui-console'

registerConsole()
const shell = document.createElement('vertique-console')
shell.context = context
shell.views = [returnsView, openReturnView]
document.querySelector('#app')!.append(shell)
```

Properties are set from JavaScript, never as attributes. A view is listed, searchable and mountable only when the context grants
every action in its `requires`. A deep link to a view the person may not use looks the same as a link to a view that does not exist.

## 6 · Route

The console either reads and writes the address under `basePath` (history routing) or, as the example does, leaves the address
to you: set `activeView` and `params`, and listen to `vertique-view-selected`. Parameters are sanitised: at most 16, each up to 256
characters, and names that look like secrets or cursors are dropped.

For a host with shorter URLs, set `shell.routeLimits = { maxParams: 8, maxValueLength: 128 }`.
Either setting can be omitted. Set `maxParams: 0` to disable route parameters. Keep sensitive data out of URLs.

When you route the view yourself, the console does not write the address. A view that changes only its parameters makes the console
raise `vertique-params-changed` with `{ id, params, replace }`, where `params` are the cleaned parameters. Write them to your address and
pass them back as `params`.

```ts
shell.addEventListener('vertique-view-selected', (event) => {
  const { id, params } = (event as CustomEvent<{ id: string; params?: Record<string, string> }>).detail
  go(id, params ?? {})
})
shell.addEventListener('vertique-params-changed', (event) => {
  const { id, params, replace } = (event as CustomEvent<{ id: string; params: Record<string, string>; replace: boolean }>).detail
  go(id, params, replace)
})
window.addEventListener('popstate', apply)   // apply() sets shell.activeView and shell.params from the address
```

## 7 · Add a view of your own

A view is a plain value. The one in the example mounts a table and loads lazily:

```ts
export const returnsView = defineView({
  id: 'returns', label: 'Returns', requires: ['shop.returns.read'], icon: 'package', group: 'Shop',
  async mount(container, context, signal) {
    const { registerReturns } = await import('./returns-element.js')
    if (signal.aborted) return () => {}        // unmounted while the module loaded
    registerReturns()
    const element = document.createElement('shop-returns')
    element.context = context
    container.replaceChildren(element)
    return () => element.remove()               // the only cleanup, run exactly once
  }
})
```

The next guides add [forms and tables](2-forms-and-tables.md) and show [how to write the element](../build/1-first-view.md).

## What you should see

- A navigation rail listing Overview, Returns and Open a return, and a search palette on Ctrl K or ⌘K.
- Switching **Role** to *Clerk* removes the Approve action. The shop would refuse it anyway.
- Switching **Theme** to *Ember* changes colours and corner radius in place; **Mode** and **Language** change in place too.
- In the network log only same-origin requests, and no inline script or style.

## Common mistakes

- **Putting the token in a property or attribute.** It belongs in your request handler.
- **Setting `context` as an HTML attribute.** It is an object: assign it as a property.
- **Forgetting `register…()`.** Importing defines nothing; an unregistered tag is an unknown element.
- **Granting an action the server does not honour.** The element shows a button and the server answers 403. Pass the intersection.
