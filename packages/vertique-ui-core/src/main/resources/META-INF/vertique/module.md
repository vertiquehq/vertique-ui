# UI Core Module

> **Status:** Alpha
> **Package:** `@vertique/ui-core` (and `@vertique/ui-core/transport`)
> **Artifact:** `dev.vertique.ui:vertique-ui-core`
> **Depends on:** No runtime packages

The runtime every other UI package shares: the context a host hands to elements, English defaults and a locale interface, view and element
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

### Locale and messages

`createUiContext` defaults to `createEnglishLocale()`. This fixed English context uses native `Intl` and the browser time zone.
Its `update()` has no effect. Declare English defaults with `defineMessages` using text, `{name}` and `{count, number}`.
The build checks these defaults. Rich formatting returns plain text in English mode.

Pass your own `LocaleContext` as `locale`, or import `createLocaleContext` from `@vertique/ui-i18n` for translated catalogues,
language switching, rich messages and full ICU formatting. The host owns the lifetime of a supplied locale.
The fixed English locale exposes `formatLocale: "en"`. The optional `LocaleContext.formatLocale` identifies the committed formatting locale. A host can
use English messages with Irish dates, for example. Fall back to `language` if the property is absent.

### Java asset packs

`dev.vertique.ui.UiAssets.of(slugs…)` reads each pack under `META-INF/vertique-ui/<slug>/`, verifies its manifest and every checksum (a pack with built-in messages also lists its `messages.en.json` English catalogue),
and fails at startup for a missing, duplicated, corrupt or mixed-version pack. `mount(prefix)` gives content-hashed URLs and an
exact-allowlist `find(rawPath)`. The first URL segment is the composition hash, so a release has new URLs.

---

## Key Classes

| Name | Role |
| --- | --- |
| `createUiContext`, `createEnglishLocale` | The host-side context and locale |
| `defineMessages`, `defineMessage`, `MessageDescriptor`, `FormatMessage` | Declaring messages and formatting them |
| `defineView`, `defineElement` | View descriptors and element registration |
| `createTransport`, `segment`, `query`, `decimal`, `Problem` | Requests, URL building and error documents |
| `UiAssets`, `UiAsset`, `UiAssetsException` | Java pack loading and serving |

---

## Extension Points

- **Request handler.** `createUiContext({ request, capabilities })` takes your function that performs the request; it adds credentials,
  so the UI never sees them. `createTransport(handler)` wraps one for use without a context.
- **Optional internationalization.** With `@vertique/ui-i18n`, supply message catalogues per namespace and language, lazily, as text or precompiled messages (`LocaleMessages`).
- **Optional formats.** `formats` on the locale options names number, date and time formats for messages.
- **Pack manifest.** A third-party module ships its own `META-INF/vertique-ui/<slug>/manifest.properties`
  (`format=1`, `name`, `version`, `coreMajor`, `requires`, one `sha256.<file>` per file). All packs served together must share one version.

---

## Dependencies

No npm runtime dependencies. Java 21 or later. The Java artifact has no third-party dependency.

---

## Common Mistakes

- **Putting a token in the context.** The transport handler adds credentials; the context never holds them.
- **Calling `fetch` in a view.** Use the context's transport so cancellation and problem decoding apply.
- **Calling `formatMessage` with a literal.** Declare messages with `defineMessages` at module level, or the build cannot extract and precompile them.
- **Building a message from pieces.** Translate whole sentences with named placeholders, never fragments that you join.
- **Mixing versions of packs.** `UiAssets.of` refuses it at startup.
