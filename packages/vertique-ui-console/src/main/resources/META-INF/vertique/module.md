# UI Console Module

> **Status:** Alpha
> **Package:** `@vertique/ui-console`
> **Artifact:** `dev.vertique:vertique-ui-console`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-components`, `lit`

`<vertique-console>`: an application shell with navigation, an overview, search and commands, a place to mount your views, and
the session behaviour (revocation, expiry) in one place.

---

## When To Use It

Use it when an application has several views and wants one consistent frame. A single view can mount without it.

---

## Core Concepts

### Element

Call `registerConsole()` once. Properties: `context`, `views`, `activeView`, `params`, `basePath`, `userName`, `workspace`,
`overview`, `commands`, `savedViewStore`, `intents`, `linkFor`, `shortcuts`.

### Routing

The host owns routing. Either set `activeView` and `params` and listen to `vertique-view-selected`, or give `basePath` and let the
console build links. The container passed to a view has `route` and raises `vertique-route-change` for a parameter-only change.
`vertique-view-selected` fires only when the view itself changes.

### Views and access

A view the context does not grant is absent from navigation, search and deep links; a deep link to it looks like an unknown one.
Malformed or duplicate descriptors are dropped with a warning.

### Slots and styling

Slots: `tools`, `workspace`, `user`. The rail takes `--vq-console-rail-bg` and `--vq-console-rail-ink`; everything else follows the tokens.

---

## Key Classes

| Name | Role |
| --- | --- |
| `registerConsole` | Defines `<vertique-console>` |
| `ConsoleElement`, `ConsoleRoute`, `ConsoleViewContainer` | Element and route types |
| `ConsoleCommand`, `ConsoleIntent`, `ConsoleOverviewCard` | Commands, deep-link intents and overview cards |
| `ConsoleSavedView`, `ConsoleSavedViewStore`, `createSessionSavedViewStore` | Saved views |
| `OVERVIEW_ID` | The reserved id of the overview |

---

## Extension Points

- **Views** from `defineView` in `@vertique/ui-core`.
- **Commands and overview cards** supplied by the host.
- **Saved-view store**: use the session store or your own.

---

## Dependencies

`@vertique/ui-core`, `@vertique/ui-components`, `lit`. The default brand label is generic; replace it through the element's properties.

---

## Common Mistakes

- **Putting routing inside a view.** The host owns the address bar.
- **Using the id `overview` for your own view.** It is reserved.
