# UI Components Module

> **Status:** Alpha
> **Package:** `@vertique/ui-components`
> **Artifact:** `dev.vertique.ui:vertique-ui-components`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-design`

Build a context-aware element with the browser's own DOM or your preferred renderer. Importing the package registers no elements.

---

## When To Use It

Use this package when writing an element or asking for confirmation in a view. Applications using only the packaged console, table or forms can use their registration functions directly.

---

## Core Concepts

### Context lifecycle

Extend `withUiContext(HTMLElement)` for a native element. Assign its `context` property, including before upgrade if needed.
The element subscribes on connection, detaches on removal or replacement and restores its original language and direction when the context ends.
Override `onContextChanged()` for connection, replacement and disposal. Redraw translated text in `onLocaleChanged()`. `this.formatMessage(descriptor, values)` formats a message declared with `defineMessages`; without a live context it formats the English source with one shared English-only locale context in the runtime time zone, so plurals and numbers still follow ICU rules for English.
Use `onInvalidated(key, reason)` to clear affected data and `onDisconnect()` to release host resources.

### Tickets

A `SessionTicket` remains current only while attached to the same live context and until a newer request on its channel or invalidation of the keyed resource. Pass its `signal` to the request and check `ticket.current()` before applying the answer.

### Styles and confirmations

Assign `shadowRoot.adoptedStyleSheets = sharedStyles()` to adopt the token-based styles. The function returns an empty list outside browsers with constructable stylesheet support. Add your own sheets after the shared ones.

`confirmAction(host, options)` opens a native dialog. It resolves to true only on explicit confirmation. Escape, Cancel, a click outside or removal of the host dismisses it. A destructive prompt focuses Cancel first.

---

## Key Classes

| Name | Role |
| --- | --- |
| `withUiContext`, `ContextElement` | Element mixin and its instance type |
| `SessionTicket` | Stale-result guard |
| `sharedStyles()` | Native stylesheets for a shadow root |
| `confirmAction`, `ConfirmOptions` | Accessible confirmation dialog |
| `icon(name)` | A fresh decorative SVG node, or `null` without a document |

---

## Extension Points

- Register your subclass with `defineElement` from `@vertique/ui-core`. Use `t`, `can`, `date`, `emit` and `ticket` from within the subclass.
- For a renderer with its own element base, pass that base and an optional redraw callback to `withUiContext`. The callback receives the host and, on context assignment, a change object with the previous context. Call the superclass methods if overriding browser connection callbacks.

---

## Dependencies

The public element contract uses DOM types and the core context. Icons and tokens come from the design package. No rendering library is required.

---

## Common Mistakes

- **Applying a result without checking the ticket.** A slower, older answer can overwrite a newer one.
- **Raising an event for a property the host set.** Events represent a person's intent.
- **Shadowing the context accessor.** Do not declare `context` as an initialized instance field.
