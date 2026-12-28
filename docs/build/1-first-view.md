# Build 1 · Your first view

**Goal:** a view of your own that the console lists beside any other, that cleans up after itself, and that needs nothing from the
Vertique packages but their public exports.

**You need:** `@vertique/ui-core` (for `defineView` and `UiContext`), `@vertique/ui-components` (for `withUiContext`) and **your own data
client**. The foundation owns no domain. The finished versions are in the example:
[`returns.ts`](../../examples/standalone/src/returns.ts) and [`returns-element.ts`](../../examples/standalone/src/returns-element.ts).
The catalogue's *Authoring* page mounts a smaller one beside it.

## 1 · The smallest element

An element is plain DOM. It extends `withUiContext(HTMLElement)`, and the mixin subscribes to the context when the element
connects, releases everything when it leaves or when the context is replaced or disposed, calls your hooks when the context or
the language changes, and keeps `lang` and `dir` on the host. No rendering library is required.

```ts
import { defineMessages } from '@vertique/ui-core'
import { sharedStyles, withUiContext } from '@vertique/ui-components'

// Declared once at module level: the id, the English text and a note for translators.
const messages = defineMessages({
  title: { id: 'hello.title', defaultMessage: 'Hello, shop', description: 'Heading of the hello view' },
  can: {
    id: 'hello.can',
    defaultMessage: 'Can approve returns: {answer}',
    description: 'Shows whether the user may approve returns. {answer} is "yes" or "no".'
  }
})

class HelloShop extends withUiContext(HTMLElement) {
  readonly #shadow = this.attachShadow({ mode: 'open' })

  constructor() {
    super()
    this.#shadow.adoptedStyleSheets = sharedStyles()
  }

  protected override onContextChanged(): void {
    this.draw()                              // also runs on connect, before any context arrives
  }

  protected override onLocaleChanged(): void { this.draw() }

  draw(): void {
    const view = document.createElement('section')
    view.className = 'view'
    const title = document.createElement('h2')
    title.textContent = this.formatMessage(messages.title)
    const answer = document.createElement('p')
    answer.textContent = this.formatMessage(messages.can, { answer: this.can('shop.returns.approve') ? 'yes' : 'no' })
    view.append(title, answer)
    this.#shadow.replaceChildren(view)       // one call replaces the old drawing; nothing is left to clean up
  }
}
```

- `this.formatMessage(descriptor, values)` formats an [ICU message](../use/3-session-access-language.md#language-direction-and-time-zone) declared with `defineMessages`. The English text is both the source and the fallback.
- `this.can(action)` is the one permission check. It answers `false` once the context is disposed.
- `this.emit(name, detail)` raises a bubbling, composed event. Raise events for a person's **intent** only, never for a property you were given.
- Override `onContextChanged()`, `onInvalidated(key)` and `onDisconnect()` for the lifecycle. Do not add your own `connectedCallback` listeners.
- Set text with `textContent` and never build markup from a string; a cell, label or notice is text, never HTML.
- **Prefer Lit?** Use it: `class HelloShop extends withUiContext(LitElement, host => host.requestUpdate())`, with
  `static override styles = sharedStyles()` and `context: { attribute: false, noAccessor: true }` in `static properties`.
  The example's `returns-element.ts` is written this way.
  Nothing in the packages forces a rendering library on your elements.

## 2 · Describe it as a view

```ts
import { defineElement, defineView } from '@vertique/ui-core'

export const helloView = defineView({
  id: 'hello',                    // lowercase letters, digits, . _ - ; "overview" is reserved
  label: 'Hello',
  requires: [],                   // the actions the context must grant for this view to be listed and mounted
  icon: 'info',                   // a Lucide name from @vertique/ui-design
  group: 'Shop',
  async mount(container, context, signal) {
    defineElement('shop-hello', HelloShop)          // idempotent for the same class; an error for a different one
    if (signal.aborted) return () => {}             // unmounted while loading
    const element = document.createElement('shop-hello') as HelloShop
    element.context = context
    container.replaceChildren(element)
    return () => element.remove()                   // the only cleanup, run exactly once
  }
})
```

`defineView` validates and freezes the descriptor and registers nothing: a view is a value. Hand it to a console with
`shell.views = [helloView, ...]`, or call `mount` yourself on any container.

- **`mount(container, context, signal)`** may be async. `signal` aborts when the console selects something else or the context
  ends. A late result of a mount that was already replaced is discarded and its cleanup runs once.
- **Duplicate ids and malformed descriptors** are dropped by the console with a warning naming the reason, never thrown at the person.
- **A missing right** hides the view everywhere: navigation, search and deep links. A deep link looks the same as an unknown one.

## 3 · Load data the safe way

Read through `context.transport`, never `fetch`: the host's handler adds credentials, and the transport validates the request,
decodes problems and classifies the outcome.

```ts
protected override onContextChanged(): void {
  if (this.context && this.can('shop.returns.read')) void this.#load()
}

async #load(): Promise<void> {
  const ticket = this.ticket('list', 'returns')        // supersedes the previous request on this channel
  const result = await this.context!.transport.read<ReturnPage>({
    operation: 'shop.returns.read', method: 'GET', path: `/shop/returns${query({ cursor })}`, signal: ticket.signal
  })
  if (!ticket.current()) return                        // a newer request, a new context or invalidation: apply nothing
  switch (result.kind) {
    case 'ok': this.#rows = result.data.items; this.draw(); break
    case 'problem': /* the server answered with an error: result.problem.status, .code, .errors */ break
    case 'failed': /* 'cancelled' | 'network' | 'invalid' */ break
  }
}
```

A ticket is current only while the element is attached to the same live context, nothing newer was issued on that channel and the
keyed resource (`returns`) was not invalidated. That one check removes the three classic bugs: a slow answer overwriting a fast one,
an answer arriving after the session changed, and an answer re-showing something that was just revoked.

## 4 · Writes: one at a time, never repeated

```ts
if (!context.begin(`return:${id}`)) return              // one command per resource across every view on the context
try {
  const result = await context.transport.write({ operation: 'shop.returns.approve', method: 'POST', path: `/shop/returns/${segment(id)}/approve` }, 'applied')
  // applied | accepted | refused | unknown | cancelledBeforeDispatch
} finally {
  context.end(`return:${id}`)
}
```

`accepted` means recorded, not finished. `unknown` means the answer was lost: **read the resource**, and never send the write again
on your own. A destructive action asks first with `confirmAction(invoker, { title, description, confirm, cancel, danger })`, a native
dialog that resolves `false` for Escape, Cancel, a click outside and the invoker leaving the page, and returns focus afterwards.

## 5 · Give the host a typed surface

Describe the element's properties and the one event it raises, and use no library type in them:

```ts
export interface ReturnSelectedDetail { readonly returnId: string | null }

export interface ShopReturnsElement extends HTMLElement {
  context?: UiContext
  returnId?: string              // set from a router: raises no event
}

declare global {
  interface HTMLElementTagNameMap { 'shop-returns': ShopReturnsElement }
}
```

## What you should see

- The view appears in the console only for a person whose context grants `requires`.
- Opening and leaving it repeatedly leaves no subscription behind. The catalogue's request log and the example's tests show one
  request per ticket and none after the element is removed.
- Replacing the context (the example's *Role* control) discards rows, selection and notices, and loads again.

## Common mistakes

- **Fetching outside the transport.** You lose the cancellation, the problem decoding and the credential rule.
- **Applying a result without `ticket.current()`.** The oldest bug in front-end data code.
- **Raising an event for a value you were given.** A router that sets `returnId` must not get an echo.
- **Importing from another package's `src`.** Public names only: if you need something, it is missing from the public surface.
- **Using the prefix `vertique-`.** Those names belong to the foundation. Use your own, such as `shop-`.

Next: [a component module](2-component-module.md).
