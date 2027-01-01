# Vertique UI

Build a form from the JSON Schema your API already provides. Show validation errors beside the fields
that caused them. Keep the router, sign-in flow and design system your application already uses.

**MIT · Alpha** · [Documentation](https://vertique.dev/ui/docs/) · [Releases](https://github.com/vertiquehq/vertique-ui/releases)

Install the form and its context from [npm](https://www.npmjs.com/package/@vertique/ui-forms).

```sh
npm install @vertique/ui-core @vertique/ui-forms
```

Java applications can [serve the prebuilt assets](docs/use/4-serve-from-java.md) from
[Maven Central](https://central.sonatype.com/artifact/dev.vertique.ui/vertique-ui-forms) without a Node build.

## Try it locally

Use Node.js 24.24.0 and pnpm 10.34.10. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @vertique/example dev
```

Open the URL printed by Vite. In the [shop returns example](examples/standalone/README.md), select a return,
switch from manager to clerk and see which actions remain. Try an invalid refund amount, then change the theme.
The example uses an in-memory server and requires no account.

## From schema to a working form

A refund form can use the schema from a workflow step or any REST endpoint. The host can supply just the
schema for the current action. The browser needs no access to the full workflow definition.
The form renders a [supported subset of JSON Schema](docs/use/2-forms-and-tables.md).
If it cannot safely edit a schema, it explains why and blocks submission.

```ts
import { registerForm } from '@vertique/ui-forms'

registerForm()
const form = document.createElement('vertique-form')
form.context = context  // the application's UI context
form.schema = {
  type: 'object',
  required: ['amount', 'reason'],
  properties: {
    amount: { type: 'string', format: 'decimal', title: 'Refund amount' },
    reason: { type: 'string', minLength: 10, title: 'Reason for refund' }
  }
}
document.body.append(form)
```

Your submit handler calls `await form.validate()` and sends the validated value through your client.
When Vertique REST returns field violations, assign `result.problem.errors` to `form.issues` on refusal.
For another API, map its errors to the same field pointers, types and arguments. The form can then show
the message in the user's language while preserving the draft.

- **Embed one component.** See the same [form and table in React, Vue, Angular, Svelte and plain HTML](docs/use/2-forms-and-tables.md#embed-both-elements-in-an-existing-application).
  The console is optional. Your server controls row order, paging and filtering.
- **Decide which fields people edit.** [Field modes](docs/use/2-forms-and-tables.md) keep supplied values
  read-only, hidden or excluded. Always verify sensitive values on the server.
- **Use your own language and brand.** English works by default. Supply a locale adapter or add
  [FormatJS support](docs/use/3-session-access-language.md) for translated messages. Apply
  [theme tokens](docs/use/5-theme-and-brand.md) across the components in light, dark or system mode.
- **Explore the components.** Run `pnpm storybook` to open the [catalogue](catalogue/README.md).
  Java applications can [serve the compiled assets from the classpath](docs/use/4-serve-from-java.md).

## Packages

| Package | Gives you |
| --- | --- |
| `@vertique/ui-core` (+ `/transport`) | The context a host hands to elements, locale, views, the HTTP transport, and the Java `UiAssets` loader |
| `@vertique/ui-i18n` (optional) | [Translated catalogues and ICU messages](docs/use/3-session-access-language.md) with FormatJS. Core provides English by default. |
| `@vertique/ui-design` | Tokens, `theme.css` (light, dark, brandable) and icons |
| `@vertique/ui-components` | `withUiContext`, native `sharedStyles()`, icons and `confirmAction` |
| `@vertique/ui-forms` | `registerForm()` → `<vertique-form>`, a validated form from a JSON Schema |
| `@vertique/ui-table` | `registerTable()` → `<vertique-table>`, a table whose order and paging the server owns |
| `@vertique/ui-console` | `registerConsole()` → `<vertique-console>`, the application shell |

For component builds, [`@vertique/ui-build`](packages/vertique-ui-build/README.md) generates npm and Java assets from the same source. Install it as a development dependency only.

For Storybook and tests, add [`@vertique/ui-testing`](packages/vertique-ui-testing/README.md) as a development dependency. It provides pseudolocalization, DOM helpers and palette checks through npm only.

Importing a package registers nothing. You call each `register…()` once.

## Learn it

[docs/README.md](docs/README.md) has two routes:

- **Use** the packages: [first application](docs/use/1-first-application.md), [forms and tables](docs/use/2-forms-and-tables.md),
  [session, access and language](docs/use/3-session-access-language.md), [serve from Java](docs/use/4-serve-from-java.md),
  [theme and brand](docs/use/5-theme-and-brand.md).
- **Build** your own: [a view](docs/build/1-first-view.md), [a component module](docs/build/2-component-module.md),
  [test, document and ship](docs/build/3-test-document-ship.md).

Each runtime package's `module.md` (under `src/main/resources/META-INF/vertique/`) is its short reference.

## Contributing

See [Contributing](CONTRIBUTING.md) for setup, checks and pull requests. Please [report security issues privately](SECURITY.md).

## Public types

The [native inventory example](tests/consumer/native/main.ts) compiles and bundles from the tarballs before the test installs Lit. To migrate an earlier preview, replace `extends UiElement` with `extends withUiContext(HTMLElement)`, adopt the sheets returned by `sharedStyles()` and append the SVG returned by `icon(name)`. The [authoring guide](docs/build/1-first-view.md) also covers existing Lit elements.

`pnpm test:consumer` checks all typed exports and compiles a [native field widget](tests/consumer/field-extension.ts) against the tarballs. It also adds a Lit type to a temporary copy of a table column and requires the check to catch it.

Run `pnpm test:portability` for the same strict declaration check used by CI. It accepts no vendor type exceptions. Forms use [per-instance bindings](packages/vertique-ui-forms/src/main/resources/META-INF/vertique/module.md#extension-points) in place of a renderer subclass. Lit remains a runtime dependency of the packaged views.

## License

Vertique UI is available under the [MIT License](LICENSE), including the components, developer tools, guides and examples.
Keep the copyright and permission notice when redistributing copies or substantial portions.

Third-party code retains its own terms. See the bundled notices for [Lit](packages/vertique-ui-core/NOTICE),
[Lucide](packages/vertique-ui-design/NOTICE), [FormatJS](packages/vertique-ui-i18n/NOTICE) and
[TanStack](packages/vertique-ui-table/NOTICE). The Maven Wrapper scripts use the [Apache License 2.0](LICENSES/Apache-2.0.txt).
