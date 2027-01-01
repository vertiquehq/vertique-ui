# UI Console Module

> **Status:** Alpha
> **Package:** `@vertique/ui-console`
> **Artifact:** `dev.vertique.ui:vertique-ui-console`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-components`, `lit`

`<vertique-console>`: an application shell with navigation, an overview, search and commands, a place to mount your views, and
the session behaviour (revocation, expiry) in one place.

---

## When To Use It

Use it when an application has several views and wants one consistent frame. A single view can mount without it.

---

## Core Concepts

### Element

Call `registerConsole()` once. Properties: `context`, `views`, `activeView`, `params`, `routeLimits`, `basePath`, `userName`, `workspace`,
`overview`, `commands`, `savedViewStore`, `intents`, `linkFor`, `shortcuts`.

### Events

`ConsoleElementEventMap` names every event with its detail type. All bubble and cross shadow boundaries.

| Event | Detail | Fires |
| --- | --- | --- |
| `vertique-view-selected` | `ConsoleViewSelectedDetail` (`{ id, params? }`) | The selected view changes. A change from the browser history carries only `id`. |
| `vertique-params-changed` | `ConsoleParamsChangedDetail` (`{ id, params, replace }`) | A view changes only its parameters while the host routes the view (`activeView` is set), whether or not `basePath` is set. `params` are the cleaned parameters; `replace` is true when the view asked to replace the history entry. Not raised when the view changes, when the parameters are unchanged, or when the console routes itself. |
| `vertique-overview-refresh` | `ConsoleOverviewRefreshDetail` (`{ id }`) | The person presses refresh on a `refreshable` overview card. |

### Framework types

The package ships type-only entries, so a host needs no hand-written element declarations. Import the one for your framework once, anywhere in the project. The main entry never imports a framework.

```ts
import type {} from '@vertique/ui-console/react'   // React 19 JSX
import type {} from '@vertique/ui-console/vue'     // Vue 3.5: the tag's props and $emit events
import type {} from '@vertique/ui-console/svelte'  // Svelte 5: the tag's attributes and handlers
```

Each entry declares the tag for its framework. React types the JSX tag with the writable properties above and an `onvertique-view-selected` handler prop. Vue registers the tag in `GlobalComponents` with its props and `$emit` events, for Vue's template type checking. Svelte adds the tag's attributes and `on<event>` handlers, such as `onvertique-view-selected`, to `svelte/elements`. Each handler receives the typed event. Only the writable properties are accepted. A misspelled property or a wrong detail field fails to compile in React and in plain TypeScript.

Templates are type-checked in the build of this repository: React with `tsc`, Vue with `vue-tsc` and Svelte with `svelte-check`. The checks reject a misspelled property, a wrong value type and a wrong event detail field. For Vue, set `vueCompilerOptions.strictTemplates`; without it `vue-tsc` accepts unknown property names.

Plain pages get the same typing from the event map: `document.createElement('vertique-console').addEventListener('vertique-view-selected', event => event.detail.id)`. `ConsoleElementEventMap` names every event and its detail type.

Angular templates bind with `CUSTOM_ELEMENTS_SCHEMA`. With `strictTemplates`, `$event` in `(vertique-view-selected)="..."` is typed from the event map, so `$event.detail` has the declared fields and a wrong field fails `ngc`. Read the element through `viewChild.required<ElementRef<ConsoleElement>>('ref')` (or `@ViewChild`) for a typed element reference. Property bindings such as `[views]="..."` are not checked under `CUSTOM_ELEMENTS_SCHEMA`: a misspelled or mistyped one compiles.

### Routing

The host owns routing. Either set `activeView` and `params` and listen to `vertique-view-selected` and `vertique-params-changed`, or
give `basePath` and let the console build links. The container passed to a view has `route` and raises `vertique-route-change` for a
parameter-only change. `vertique-view-selected` fires only when the view itself changes.

Parameters are string values the console cleans before it uses them: at most 16, each 1 to 256 characters without a control
character. It drops the rest in key order, and drops any name that looks like a secret, cursor or draft. A view asks to change
them with a bubbling `vertique-navigate` event `{ params, replace }`.

Set `routeLimits` to tighten either limit for one console. `maxParams` accepts 0–16 and `maxValueLength`
accepts 0–256 UTF-16 code units. Zero disables parameters. Missing or invalid settings use the corresponding maximum.
Replace the object to change limits. Tightening them cleans the current route without emitting a navigation request.
Increasing them leaves dropped values out until the host supplies them again.

With `activeView` set, the host owns the address: the console writes nothing to the URL or the history, whether or not `basePath`
is set, and raises `vertique-params-changed` `{ id, params, replace }` when a view changes only its parameters. Write the cleaned
`params` to your address, replacing the entry when `replace` is true, and pass them back as `params`. With `basePath` set and
`activeView` not set, the console writes the address itself and raises no such event.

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
