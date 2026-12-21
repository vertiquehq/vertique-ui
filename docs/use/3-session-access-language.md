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

```ts
import { createLocaleContext, createUiContext } from '@vertique/ui-core'

const locale = createLocaleContext({ languages: ['fi-FI', 'en'], timeZone: 'Europe/Helsinki' })
const context = createUiContext({ request, capabilities, locale })   // you own `locale`; dispose it yourself

await locale.update({ languages: ['ar', 'en'], formatLocale: 'ar-EG' })   // elements redraw in place; direction follows
```

- **English is the source text and the fallback.** A message without a translation shows English and the element stays usable.
- **Catalogues** are supplied with `load(namespace, language, signal)`, or short `overrides` keyed by language tag. A namespace is the
  first dotted segment of a key: `table` in `table.filters.apply`.
- **Formats** (`locale.number`, `locale.date`) use `Intl` in the zone you choose. Pass an invalid zone and you get an error, not a
  silent default.
- **Direction** follows the language unless you set it. Elements use logical properties, so right-to-left needs no second stylesheet.

The example's *Language* control changes formats and direction; its messages stay English because it loads no catalogue. In the
[catalogue](../../catalogue/README.md), the toolbar does the same for every story.
