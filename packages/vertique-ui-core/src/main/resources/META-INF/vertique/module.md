# UI Core Module

> **Status:** Alpha
> **Package:** `@vertique/ui-core` (and `@vertique/ui-core/transport`)
> **Artifact:** `dev.vertique:vertique-ui-core`
> **Depends on:** `@formatjs/intl` (pinned), delivered with the pack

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

### Locale and messages

`createLocaleContext` formats messages with [FormatJS](https://formatjs.github.io/) (`@formatjs/intl`) and reads the host's language
preferences, number and date formats and time zone. A host needs no FormatJS of its own. A message is
[ICU MessageFormat](https://unicode-org.github.io/icu/userguide/format_parse/messages/): `plural`, `select`, `selectordinal`,
`number`, `date` and `time` styles and skeletons. Formatted text and values are always text, never markup.

**Define messages once, at module level.** A descriptor has an id, the English text and a description for translators:

```ts
import { defineMessages } from '@vertique/ui-core'

export const messages = defineMessages({
  loaded: {
    id: 'inbox.loaded',
    defaultMessage: '{count, plural, one {# task loaded} other {# tasks loaded}}',
    description: 'Status line above the task list. {count} is the number of loaded tasks.'
  }
})

locale.formatMessage(messages.loaded, { count: 3 })   // "3 tasks loaded"
this.formatMessage(messages.loaded, { count: 3 })     // inside an element made with withUiContext
```

- The id is the catalogue key. Its first dotted segment is the namespace the loader receives (`inbox`).
- A bare `{count}` prints the number as is, with no digit grouping. Write `{count, number}` or a `plural` where grouping matters.
- Missing values render as empty text and the English source never throws, so a message always shows something readable.
- `formatMessage` shows tags such as `<b>…</b>` as text. `formatRich` renders them through the tag functions you pass, and returns
  the text parts and the tag results in order, so a view can put them into its own template:
  `locale.formatRich(messages.terms, {}, { link: (chunks) => anchor(chunks) })`. A tag without a function appears as text.
- `locale.number`, `locale.date`, `locale.list` and `locale.relativeTime` format single values with the same locale and zone.

**Resolution.** For each message the context tries every language of the preference list in order (`fi-FI`, then `fi`, then the next
language). At each step a host override wins over the package text. English, from the descriptor, is last. A message that fails to
parse or format is reported as `malformed` and the next candidate is used. A namespace loads lazily the first time one of its
messages is formatted.

**Host catalogues.** `load(namespace, language, signal)` returns a flat object from message id to message, or `undefined` for none.
A message is ICU text, or the same message precompiled with `formatjs compile --ast` so the browser need not parse it. `overrides`
takes the same shape keyed by language tag. Text is parsed when first used. Non-string, non-precompiled values are ignored.

**Named formats.** Set formats once and select them by name in messages, for example `{amount, number, price}`:

```ts
createLocaleContext({
  languages: ['fi-FI', 'en'],
  formats: { number: { price: { style: 'currency', currency: 'EUR' } } }
})
```

**Extraction.** Built-in messages are extracted by the build into `dist/messages.en.json` in each package and shipped precompiled.
Applications use the FormatJS CLI the same way; see the language guide.

### Java asset packs

`dev.vertique.ui.UiAssets.of(slugs…)` reads each pack under `META-INF/vertique-ui/<slug>/`, verifies its manifest and every checksum (a pack with built-in messages also lists its `messages.en.json` English catalogue),
and fails at startup for a missing, duplicated, corrupt or mixed-version pack. `mount(prefix)` gives content-hashed URLs and an
exact-allowlist `find(rawPath)`. The first URL segment is the composition hash, so a release has new URLs.

---

## Key Classes

| Name | Role |
| --- | --- |
| `createUiContext`, `createLocaleContext` | The host-side context and locale |
| `defineMessages`, `defineMessage`, `MessageDescriptor`, `FormatMessage` | Declaring messages and formatting them |
| `defineView`, `defineElement` | View descriptors and element registration |
| `createTransport`, `segment`, `query`, `decimal`, `Problem` | Requests, URL building and error documents |
| `UiAssets`, `UiAsset`, `UiAssetsException` | Java pack loading and serving |

---

## Extension Points

- **Request handler.** `createUiContext({ request, capabilities })` takes your function that performs the request; it adds credentials,
  so the UI never sees them. `createTransport(handler)` wraps one for use without a context.
- **Catalogue loader.** Supply message catalogues per namespace and language, lazily, as text or precompiled messages (`LocaleMessages`).
- **Formats.** `formats` on the locale options names number, date and time formats for messages.
- **Pack manifest.** A third-party module ships its own `META-INF/vertique-ui/<slug>/manifest.properties`
  (`format=1`, `name`, `version`, `coreMajor`, `requires`, one `sha256.<file>` per file). All packs served together must share one version.

---

## Dependencies

One runtime dependency: `@formatjs/intl`, pinned exactly. npm installs it with the package. The Java pack carries it as `runtime-formatjs-intl.js`, linked like the Lit runtime, so the classpath needs nothing else. It uses no `eval` or `new Function`, so a strict Content Security Policy needs no `unsafe-eval`. Java 21 or later. The Java artifact has no third-party dependency.

---

## Common Mistakes

- **Putting a token in the context.** The transport handler adds credentials; the context never holds them.
- **Calling `fetch` in a view.** Use the context's transport so cancellation and problem decoding apply.
- **Calling `formatMessage` with a literal.** Declare messages with `defineMessages` at module level, or the build cannot extract and precompile them.
- **Building a message from pieces.** Translate whole sentences with named placeholders, never fragments that you join.
- **Mixing versions of packs.** `UiAssets.of` refuses it at startup.
