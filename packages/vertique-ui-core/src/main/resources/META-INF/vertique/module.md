# UI Core Module

> **Status:** Alpha
> **Package:** `@vertique/ui-core` (and `@vertique/ui-core/transport`)
> **Artifact:** `dev.vertique:vertique-ui-core`
> **Depends on:** nothing at runtime

The runtime every other UI package shares: the context a host hands to elements, locale and message catalogues, view and element
registration, the HTTP transport, and the Java `UiAssets` loader that serves the packs from the classpath. Importing the package
registers nothing.

---

## When To Use It

Always: every UI package needs it, and an application that writes its own views or elements imports it directly. Use the Java side
when a JVM service serves the UI assets.

---

## Core Concepts

### Context

`createUiContext` builds the one object an element receives (assigned as the JavaScript property `context`, never as an attribute).
It carries the granted actions (`can`), the locale, the transport, a `signal` that aborts when the session ends, and the
`invalidate`, `subscribe`, `begin`, `end` and `pending` helpers. Replacing the context discards everything an element derived from the old one. A token never belongs in it.

### Views and elements

`defineView` validates and freezes a view descriptor (`id`, `label`, `requires`, `icon`, `group`, `mount(container, context, signal)`)
and registers nothing. `defineElement` defines a custom element; it accepts the same constructor twice and throws for a different
one under the same name.

### Transport

`@vertique/ui-core/transport` offers `createTransport`, `segment`, `query`, `decimal` and `Problem`. `read` and `write` return a
result you switch on: `ok`, `problem` (the server answered with an error document), `failed`, and for writes `applied`, `accepted`,
`refused`, `unknown` and `cancelledBeforeDispatch`. A write is never repeated automatically; `unknown` means read the resource.

### Locale

`createLocaleContext` resolves messages with the English text as fallback, formats numbers, dates and lists for the language and
time zone, reports a missing catalogue as a diagnostic, and exposes direction.

### Java asset packs

`dev.vertique.ui.UiAssets.of(slugs…)` reads each pack under `META-INF/vertique-ui/<slug>/`, verifies its manifest and every checksum,
and fails at startup for a missing, duplicated, corrupt or mixed-version pack. `mount(prefix)` gives content-hashed URLs and an
exact-allowlist `find(rawPath)`. The first URL segment is the composition hash, so a release has new URLs.

---

## Key Classes

| Name | Role |
| --- | --- |
| `createUiContext`, `createLocaleContext` | The host-side context and locale |
| `defineView`, `defineElement` | View descriptors and element registration |
| `createTransport`, `segment`, `query`, `decimal`, `Problem` | Requests, URL building and error documents |
| `UiAssets`, `UiAsset`, `UiAssetsException` | Java pack loading and serving |

---

## Extension Points

- **Request handler.** `createUiContext({ request, capabilities })` takes your function that performs the request; it adds credentials,
  so the UI never sees them. `createTransport(handler)` wraps one for use without a context.
- **Catalogue loader.** Supply message catalogues per language, lazily.
- **Pack manifest.** A third-party module ships its own `META-INF/vertique-ui/<slug>/manifest.properties`
  (`format=1`, `name`, `version`, `coreMajor`, `requires`, one `sha256.<file>` per file). All packs served together must share one version.

---

## Dependencies

No runtime dependencies. Java 21 or later. The Java artifact has no third-party dependency.

---

## Common Mistakes

- **Putting a token in the context.** The transport handler adds credentials; the context never holds them.
- **Calling `fetch` in a view.** Use the context's transport so cancellation and problem decoding apply.
- **Mixing versions of packs.** `UiAssets.of` refuses it at startup.
