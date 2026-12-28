# Use 3 · Session, access and language

**Goal:** the host keeps the credentials and the decisions; the elements keep working when the person, the permissions or
the language change.

Four things stay with your application, and none of them is a property of an element.

| Concern | Where it lives | The packages' part |
| --- | --- | --- |
| Credentials and the API origin | your `request` handler | Refuse a request that tries to carry them |
| Who may do what | `capabilities`, and your server | Hide what is not granted; never decide alone |
| When the session ends | `onSessionExpired`, `context.dispose()` | Abort every request, clear every subscription |
| Language, direction, time zone | a `LocaleContext` | Format and translate; fall back to English |

## Credentials: bearer token or cookie

Add either in the one place that talks to your API:

```ts
const request: RequestHandler = async (raw) => {
  const response = await fetch(`/api${raw.path}`, {
    method: raw.method,
    body: raw.body,
    headers: { ...raw.headers, authorization: `Bearer ${await freshToken()}` },   // or: credentials: 'include' + a CSRF header
    signal: raw.signal instanceof AbortSignal ? raw.signal : undefined
  })
  return { status: response.status, text: await response.text(), contentType: response.headers.get('content-type') ?? undefined }
}
```

`raw.path` is origin-relative and already encoded: it can never pick another origin. Build paths with `segment()` and
`query()` from `@vertique/ui-core/transport`; they encode values and refuse `.` and `..`.

## Capabilities

`capabilities` are the **effective** actions: the routes your server offers, intersected with what this caller may do and
with your own policy. An element calls `context.can('shop.returns.approve')` and nothing else. The server answers every
request again, so a forged button changes nothing: the example's shop refuses a clerk's approval with HTTP 403 and its test
[proves it](../../examples/standalone/src/shop.test.ts).

## Expiry

When your handler returns HTTP 401, the context disposes itself once, then calls `onSessionExpired`:

1. every in-flight request is aborted and every late answer is discarded;
2. every mounted element releases its subscriptions and shows a waiting state;
3. `context.can()` answers `false` from then on.

Create a new context after sign-in and assign it. The console mounts its views again:

```ts
const previous = shell.context
shell.context = createUiContext({ request, capabilities: await loadCapabilities() })
previous?.dispose()
```

## Revocation while the page is open

If the server answers 403 or 404 for something an element showed, the element tells the others on the same context:

```ts
context.invalidate('returns')            // every element holding returns data clears it
context.invalidate('returns:r-1001')     // or one resource
```

Keys are `:`-separated paths: invalidating a parent invalidates its children. An element that issued a request through
`ticket(channel, key)`, which `withUiContext` adds to an element, finds the ticket stale and drops a late answer, so a slow read can never restore what was just
revoked. `context.begin(key)` and `context.end(key)` hold one command per resource across every view on the context.

## Language, direction and time zone

Omit `locale` for English with native number and date formatting. No catalogues or FormatJS runtime are loaded.
Shared component defaults support text, `{name}` and `{count, number}`. Use full ICU in translations.
To switch languages, supply your own `LocaleContext` or install `@vertique/ui-i18n`. If upgrading, move the
`createLocaleContext` import from core to this package.

```ts
import { createUiContext } from '@vertique/ui-core'
import { createLocaleContext } from '@vertique/ui-i18n'

const locale = createLocaleContext({
  languages: ['fi-FI', 'en'],
  timeZone: 'Europe/Helsinki',
  load: (namespace, language, signal) => fetchCatalogue(namespace, language, signal)   // optional
})
const context = createUiContext({ request, capabilities, locale })   // you own `locale`; dispose it yourself

await locale.update({ languages: ['ar', 'en'], formatLocale: 'ar-EG' })   // elements redraw in place; direction follows
```

- **English is the source text and the fallback.** A message without a translation shows English and the element stays usable.
- **Messages are ICU MessageFormat**, formatted by [FormatJS](https://formatjs.github.io/) inside `@vertique/ui-i18n`. You need no
  FormatJS of your own, but a host that already uses it can share its catalogues.
- **Catalogues** are supplied with `load(namespace, language, signal)`, or short `overrides` keyed by language tag. A namespace is the
  first dotted segment of a message id: `table` in `table.filters.apply`.
- **Formats** (`locale.number`, `locale.date`, `locale.list`, `locale.relativeTime`) use `Intl` in the zone you choose. Pass an
  invalid zone and you get an error, not a silent default.
- **Direction** follows the language unless you set it. Elements use logical properties, so right-to-left needs no second stylesheet.

### Write your own messages

The following example is application code that always uses the optional adapter. For a reusable component,
keep the English default simple (for example, `Returns approved: {count, number}`) and put ICU plurals in the translation catalogue.

Declare each message once at module level with `defineMessages`, then format it from an element or from the locale:

```ts
import { defineMessages } from '@vertique/ui-core'

export const messages = defineMessages({
  approved: {
    id: 'shop.approved',
    defaultMessage: '{count, plural, one {# return approved} other {# returns approved}} for {customer}',
    description: 'Notice after approving returns. {count} is how many, {customer} the customer name.'
  },
  total: { id: 'shop.total', defaultMessage: 'Total {amount, number, price}', description: 'Order total. {amount} is a number in euros.' },
  due: { id: 'shop.due', defaultMessage: 'Due {when, date, short}', description: 'Due date. {when} is a date.' },
  terms: { id: 'shop.terms', defaultMessage: 'Read the <link>terms</link>', description: '<link> wraps the words that open the terms page.' }
})

this.formatMessage(messages.approved, { count: 2, customer: 'Ana' })      // in an element
locale.formatMessage(messages.total, { amount: 1234.5 })                  // anywhere
```

- A bare `{count}` prints the number as is, without digit grouping. Write `{count, number}`, or a `plural`, where grouping matters.
- **Named formats** are set once on the locale and chosen by name in the message:

  ```ts
  createLocaleContext({
    languages: ['fi-FI', 'en'],
    formats: { number: { price: { style: 'currency', currency: 'EUR' } } }   // {amount, number, price}
  })
  ```

  Dates and times use the context's time zone. `{when, date, short}` and skeletons such as `{when, date, ::yMMMd}` both follow it.
- **Rich text.** `formatMessage` shows `<link>terms</link>` as text. `formatRich` calls your tag functions instead and returns text
  and results in order. The functions return what your view needs; the packages never see your template type:

  ```ts
  const parts = locale.formatRich(messages.terms, {}, { link: chunks => anchor(chunks.join('')) })
  element.replaceChildren(...parts)    // strings and the anchors your function made
  ```

### Extract, translate and ship

Use the FormatJS tools; they read `defineMessages` calls from your sources:

```sh
pnpm add -D @formatjs/cli
pnpm exec formatjs extract 'src/**/*.ts' --format simple --out-file lang/en.json       # id → English text
# translators return lang/fi.json in the same shape: { "shop.approved": "…" }
pnpm exec formatjs verify --source-locale en --missing-keys --extra-keys --structural-equality lang/en.json lang/fi.json
pnpm exec formatjs compile lang/fi.json --format simple --out-file public/lang/fi.json          # text pack
pnpm exec formatjs compile lang/fi.json --format simple --ast --out-file public/lang/fi.ast.json  # precompiled pack
```

`verify` fails on a missing id, an extra id, an unknown placeholder or a malformed message. A pack is a plain object from message id to
text, or to the precompiled message that `--ast` writes. Return it from `load`, or pass it in `overrides`. A text pack is parsed when
a message is first used. Precompile it when you ship many messages to many users.

```ts
const locale = createLocaleContext({
  languages: ['fi-FI', 'en'],
  load: async (namespace, language, signal) => {
    const response = await fetch(`/lang/${language}.ast.json`, { signal })
    return response.ok ? await response.json() : undefined
  }
})
```

A message that cannot be parsed, or needs a value the caller did not give, is reported as `malformed` to `onDiagnostic` and the next
language, and finally the English text, is used. The result is never empty and never a raw id. Diagnostics carry only the namespace,
the id and the language.

The built-in messages of the packages are extracted the same way during their build (`dist/messages.en.json` in each package) and
ship precompiled, so they cost no parsing in the browser.

The example's *Language* control changes formats and direction; its messages stay English because it loads no catalogue. In the
[catalogue](../../catalogue/README.md), the toolbar does the same for every story.
