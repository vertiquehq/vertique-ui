# Optional UI internationalization

Install `@vertique/ui-i18n` alongside `@vertique/ui-core` for language switching, translated catalogues and ICU messages.
For a Java host add `dev.vertique.ui:vertique-ui-i18n` and select `ui-i18n` in `UiAssets.of`. The pack requires `ui-core`.
Both distributions bundle FormatJS inside the optional package.

```ts
import { createUiContext } from '@vertique/ui-core'
import { createLocaleContext } from '@vertique/ui-i18n'

const locale = createLocaleContext({ languages: ['fi', 'en'], load })
const context = createUiContext({ request, capabilities, locale })
```

Dispose the supplied locale after the last context using it is disposed. To migrate, move the factory import from core to this package.
Use simple English defaults in reusable packages so they also work without this adapter. Translations and application messages
that always use this adapter can use full ICU syntax.

### Locale and messages

`createLocaleContext` formats messages with [FormatJS](https://formatjs.github.io/) (`@formatjs/intl`) and reads the host's language
preferences, number and date formats and time zone. A host needs no FormatJS of its own. A message is
[ICU MessageFormat](https://unicode-org.github.io/icu/userguide/format_parse/messages/): `plural`, `select`, `selectordinal`,
`number`, `date` and `time` styles and skeletons. Formatted text and values are always text, never markup.

Read `locale.formatLocale` for the effective date and number formatting tag. It changes with the
committed locale snapshot, even when the message language stays the same. A failed update keeps
the previous tag. Refresh labels from a locale subscription.

**Define messages once, at module level.** A descriptor has an id, the English text and a description for translators:

```ts
import { defineMessages } from '@vertique/ui-core'

export const messages = defineMessages({
  loaded: {
    id: 'inbox.loaded',
    defaultMessage: 'Tasks loaded: {count, number}',
    description: 'Status line above the task list. {count} is the number of loaded tasks.'
  }
})

locale.formatMessage(messages.loaded, { count: 3 })   // "Tasks loaded: 3"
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
