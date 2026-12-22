# vertique-ui

Composable web components, design tokens and an application shell. Design and component helpers use native DOM APIs. The packaged views use Lit internally. Serve them from npm or a Java classpath.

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

## See it

```sh
pnpm install
pnpm build            # compile the runtime packages and test helpers
pnpm storybook        # every element in every state, with theme, language and direction controls
pnpm --filter @vertique/example dev    # a small runnable application
```

- **[Catalogue](catalogue/README.md):** the Storybook. Start at *Start here*.
- **[Standalone example](examples/standalone/README.md):** a shop-returns console with a list, a detail, a form, roles, themes and
  languages, running against an in-memory server. It uses only the public package names.

## Learn it

[docs/README.md](docs/README.md) has two routes:

- **Use** the packages: [first application](docs/use/1-first-application.md), [forms and tables](docs/use/2-forms-and-tables.md),
  [session, access and language](docs/use/3-session-access-language.md), [serve from Java](docs/use/4-serve-from-java.md),
  [theme and brand](docs/use/5-theme-and-brand.md).
- **Build** your own: [a view](docs/build/1-first-view.md), [a component module](docs/build/2-component-module.md),
  [test, document and ship](docs/build/3-test-document-ship.md).

Each runtime package's `module.md` (under `src/main/resources/META-INF/vertique/`) is its short reference.

## Work on it

```sh
pnpm build              # packages, declarations and classpath packs
pnpm typecheck && pnpm test
pnpm test:examples      # catalogue and example type checks and tests
pnpm pack:foundation    # one tarball per package
pnpm test:consumer      # install the tarballs into an empty project and build it
pnpm test:browser       # browser specifications
pnpm test:browser frameworks.spec.ts  # only the five standalone form and table hosts
```

Needs Node 24.15 or later and pnpm 10.34.10. The Java modules build with `./mvnw`; they serve the packs the frontend build produced.

## Public types

The [native inventory example](tests/consumer/native/main.ts) compiles and bundles from the tarballs before the test installs Lit. To migrate an earlier preview, replace `extends UiElement` with `extends withUiContext(HTMLElement)`, adopt the sheets returned by `sharedStyles()` and append the SVG returned by `icon(name)`. The [authoring guide](docs/build/1-first-view.md) also covers existing Lit elements.

`pnpm test:consumer` checks all typed exports and compiles a [native field widget](tests/consumer/field-extension.ts) against the tarballs. It also adds a Lit type to a temporary copy of a table column and requires the check to catch it.

Run `pnpm test:portability` for the same strict declaration check used by CI. It accepts no vendor type exceptions. Forms use [per-instance bindings](packages/vertique-ui-forms/src/main/resources/META-INF/vertique/module.md#extension-points) in place of a renderer subclass. Lit remains a runtime dependency of the packaged views.

## Status

Alpha, version `0.1.0`. The packages are not yet published; build them from this repository.

## License

Vertique UI is available under the [MIT License](LICENSE), including the components, developer tools, guides and examples.
Keep the copyright and permission notice when redistributing copies or substantial portions.

Third-party code retains its own terms. See the bundled notices for [Lit](packages/vertique-ui-core/NOTICE),
[Lucide](packages/vertique-ui-design/NOTICE), [FormatJS](packages/vertique-ui-i18n/NOTICE) and
[TanStack](packages/vertique-ui-table/NOTICE). The Maven Wrapper scripts use the [Apache License 2.0](LICENSES/Apache-2.0.txt).
