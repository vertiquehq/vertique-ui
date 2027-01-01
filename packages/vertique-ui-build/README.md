# @vertique/ui-build

Use this Node package as a development dependency when building a component library. It ships as JavaScript and runs before any components have been compiled. It has no Java artifact. Install it with `npm install --save-dev @vertique/ui-build`.

## Build a component package

Use the [component module layout](../../docs/build/2-component-module.md). This example runs from the directory containing the package manifest and `src/main/ts/index.ts`. Install the matching foundation packages there. Pin the component package and its foundation dependencies to the same version.

In the build root's `tsconfig.json`, map each exported entry to its source. Use one scope per build and one file per entry.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "paths": { "@shop/ui-returns": ["./src/main/ts/index.ts"] }
  }
}
```

Save this as `build.mjs` and run `node build.mjs` from the build root.

```js
import { readPackages, buildPackages } from '@vertique/ui-build'

const root = import.meta.dirname
const packages = readPackages(root, { scope: '@shop' })
await buildPackages({
  root,
  packages,
  version: '0.1.0',
  elements: { 'ui-returns': { 'shop-returns': 'index' } },
  names: process.argv.slice(2),
})
```

- **Entries** map the root export to `index` and each subpath to its entry name. For example, `@shop/ui-returns/client` maps to `client.ts` and requires an export named `./client`. Declare each tag in `HTMLElementTagNameMap` and set `customElements` to `dist/custom-elements.json` in the package manifest.
- **Selection** defaults to every package in the entry map. Pass package names without their scope to build a subset. The foundation build also includes its core and required local foundation packages.
- **Outputs** replace the selected packages’ `dist/` and corresponding `dist-java/META-INF/vertique-ui/<name>/` directories. The former contains ES modules, declarations and element metadata. The latter contains linked browser assets and a checksummed manifest. Include `dist-java/` as a Maven resource directory.
- **Lazy imports** must use literal paths. The Java build rewrites shared Lit and foundation imports to relative module URLs and rejects paths it cannot determine at build time.
- **Optional inputs** include `npmOnly` in `readPackages` for packages that need no classpath assets and `themeCss` in `buildPackages` for the foundation design stylesheet. See the [foundation build](../../tooling/build.mjs).

### Typed elements

The build derives typed metadata from each element's public declarations. No opt-in is required, so existing builds keep working. Manifests now also list methods and mark read-only properties. `events` appear only for an element with an `<Interface>EventMap`, and framework entries only for a package that exports them.

- **Members.** The manifest lists each property of the interface registered in `HTMLElementTagNameMap`, with `"readonly": true` for a `readonly` property, and each method with its parameters and return type. Doc comments become descriptions.
- **Event map.** Export an interface or type alias named `<ElementInterface>EventMap` from the element's entry (a map the entry does not export fails the build), for example `ReturnsElementEventMap`. Each key is an event name and each value is `CustomEvent<Detail>`, with a doc comment per event. The manifest then lists every event with its detail type. Add `interface HTMLElementEventMap extends ReturnsElementEventMap {}` to the `declare global` block to type `addEventListener`. Without a map the manifest has no `events` key.
- **Framework entries.** Declare a types-only subpath in the package manifest to receive a generated `dist/<framework>.d.ts` for every element the package declares:

```json
"exports": {
  ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" },
  "./react": { "types": "./dist/react.d.ts" },
  "./vue": { "types": "./dist/vue.d.ts" },
  "./svelte": { "types": "./dist/svelte.d.ts" }
}
```

Only `./react`, `./vue` and `./svelte` are recognised, each with exactly a `types` target. A package that does not declare one gets no file. Declaring one in a package without elements, or whose entry does not export the element interface, fails the build. The generated file is a module that imports only types from the package entry and augments its own framework (`react`, `vue` or `svelte/elements`). The main entry never imports it, and the portability check allows framework imports in these files only.

### Messages

Declare a package's built-in messages with `defineMessages` or `defineMessage` from `@vertique/ui-core`, each with an `id`, an English `defaultMessage` and a `description` for translators. The build then:

- fails when a message lacks an id, English text or description, or when one id is declared twice with different text or description;
- replaces each English default by its parsed form in `dist/` and the Java assets, so nothing is parsed in the browser (the `precompileMessages` Vite plugin does this for every source file that declares messages);
- writes the English source catalogue, extracted with `formatjs extract`, to `dist/messages.en.json`.

`collectMessages(dir)`, `extractCatalogue(dir)` and `verifyTranslations(english, translations)` are exported for release checks. `verifyTranslations` runs `formatjs verify` and reports an unknown or missing placeholder, an extra id or a malformed message. The builder depends on `@formatjs/cli` and `@formatjs/ts-transformer` for this. The optional `ui-i18n` package bundles FormatJS. Shared English defaults allow text, named arguments and unstyled numbers.

Run `pnpm test:consumer` in the foundation repository to exercise the [packed builder in a standalone project](../../tests/build.test.mjs).

## Check packed declarations

Extract the packages under a temporary project's `node_modules` by package name, with dependencies available and no workspace aliases. Pass all typed packages to the checker. A JavaScript-only build tool is outside this check.

```js
import { checkPortability } from '@vertique/ui-build/portability'

checkPortability({
  root: process.cwd(),
  packages: ['@shop/ui-returns'],
  examples: { 'screen.ts': ['@shop/ui-returns/client'] },
  strict: true,
})
```

The checker compiles every typed export, except the framework entries, and each optional example under strict NodeNext rules. Each example lists the only imports it may use. A peer requirement, missing declaration or reachable third-party type fails the check. A dependency used only by the runtime implementation is fine. Each framework entry is audited by its own rule: only `import type` statements, with its framework as the only external import.

During migration, omit `strict` and supply a reviewed `baseline` mapping entry names to arrays of dependency names and fingerprints. Each fingerprint covers the paths and comment-free declarations leading to the dependency. A changed file on that path requires review even if the vendor import stayed the same. Compare the packed declarations before accepting any change. Remove obsolete entries. Strict mode accepts no exceptions.

## Component catalogues and framework hosts

Import `catalogueConfig` from `@vertique/ui-build/authoring` in the Storybook main file. Pass absolute package
directories and story globs relative to that file. Build the components first to include their manifests.
The host supplies Storybook, the Web Components Vite framework, Docs and Accessibility addons.

For Vue, pass `isVertiqueElement` as the template compiler's `isCustomElement`. For Angular, compile with
`ngc` and add `angularLinker(transformAsync, linker)` to Vite using Babel's transform and the Angular
compiler's Babel linker. The build tool adds no framework runtime to your component.
