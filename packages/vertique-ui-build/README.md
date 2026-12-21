# @vertique/ui-build

Use this Node package as a development dependency when building a component library. It ships as JavaScript and runs before any components have been compiled. It has no Java artifact. The current review version is private and unpublished.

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

The checker compiles every typed export and optional example under strict NodeNext rules. Each example lists the only imports it may use. A peer requirement, missing declaration or reachable third-party type fails the check. A dependency used only by the runtime implementation is fine.

During migration, omit `strict` and supply a reviewed `baseline` mapping entry names to arrays of dependency names and fingerprints. Each fingerprint covers the paths and comment-free declarations leading to the dependency. A changed file on that path requires review even if the vendor import stayed the same. Compare the packed declarations before accepting any change. Remove obsolete entries. Strict mode accepts no exceptions.
