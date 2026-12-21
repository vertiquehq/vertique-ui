# UI Components Module

> **Status:** Alpha
> **Package:** `@vertique/ui-components`
> **Artifact:** `dev.vertique:vertique-ui-components`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-design`, `lit`

The base class and shared pieces for building elements that follow the context, the theme and the language.

---

## When To Use It

Import it when you write your own element or view. An application that only uses the console, forms and table does not import it directly.

---

## Core Concepts

### UiElement

`UiElement` subscribes to the context when the element connects and releases everything when it leaves, when the context is replaced
or when it is disposed. It redraws on a language change and sets `lang` and `dir` on the host. Helpers: `t(key, english, args)`,
`can(action)`, `emit(name, detail)`, `ticket(channel, resource)`. Override `onContextChanged`, `onInvalidated(key)` and
`onDisconnect`.

### Tickets

A `SessionTicket` is current only while the element is attached to the same live context, nothing newer was issued on its channel and
the keyed resource was not invalidated. Check `ticket.current()` before applying any asynchronous result.

### Shared styles and dialogs

`sharedStyles` carries the token-based look of buttons, fields, notices and views. `confirmAction(invoker, options)` shows a native
dialog and resolves `false` for Escape, Cancel, a click outside or the invoker leaving the page; focus returns to the invoker.

---

## Key Classes

| Name | Role |
| --- | --- |
| `UiElement` | Context-aware base element |
| `SessionTicket` | Stale-result guard |
| `sharedStyles` | Shared element styles |
| `confirmAction`, `ConfirmOptions` | Accessible confirmation dialog |
| `icon` | Re-export of the design package's icon helper |

---

## Extension Points

- Subclass `UiElement` and register with `defineElement` from `@vertique/ui-core`.
- Add your own styles after `sharedStyles`; read tokens, never fixed colours.

---

## Dependencies

`@vertique/ui-core`, `@vertique/ui-design`, `lit`. This package is public API, including what earlier releases kept under an internal path.

---

## Common Mistakes

- **Applying a result without checking the ticket.** A slower, older answer overwrites a newer one.
- **Raising an event for a property the host set.** Events mean a person's intent.
