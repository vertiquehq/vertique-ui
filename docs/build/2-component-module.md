# Build 2 · A component module

**Goal:** package your elements so any application can install them, register them with one call, and serve them from a Java
classpath beside the foundation's own packs.

**You need:** [Build 1](1-first-view.md). The six default runtime packages are the reference: [`packages/`](../../packages) holds the same
layout you are about to create, so copy a small one (`vertique-ui-forms`) rather than starting empty.

## 1 · Layout

```text
shop-ui/
  package.json
  tsconfig.json
  src/main/ts/
    index.ts              the public entry: types, helpers and register…()
    returns.ts            an element, its styles and its HTMLElementTagNameMap entry
  src/test/ts/            DOM-free tests
```

## 2 · The manifest

```json
{
  "name": "@shop/ui-returns",
  "version": "0.1.0",
  "type": "module",
  "sideEffects": false,
  "files": ["dist"],
  "exports": { ".": { "types": "./dist/index.d.ts", "import": "./dist/index.js" } },
  "dependencies": {
    "@vertique/ui-core": "0.1.0",
    "@vertique/ui-components": "0.1.0"
  },
  "customElements": "dist/custom-elements.json"
}
```

- **One entry.** `exports` lists every file a consumer may import. Anything not listed is private, whatever its path.
- **Exact versions.** The foundation packages are built and tested as one set. Pin them exactly. A module of plain DOM elements needs
  no other runtime dependency. If yours renders with Lit, pin `lit` as a runtime dependency. Keep its types out of the public interface.
- **`sideEffects: false`.** Importing the module must define nothing. That is what lets a bundler drop what you do not use.

## 3 · Register, never auto-register

```ts
import { defineElement } from '@vertique/ui-core'
import { ReturnsView } from './returns.js'

export type { ReturnSelectedDetail } from './returns.js'

/** Defines `<shop-returns>`. Safe to call again; it defines nothing until it is called. */
export function registerReturns(): void {
  defineElement('shop-returns', ReturnsView)
}

declare global {
  interface HTMLElementTagNameMap { 'shop-returns': ReturnsView }
}
```

- `defineElement` accepts the same class twice and **throws for a different class under the same name**, because a browser cannot
  replace a definition. Two copies of your module on one page therefore fail loudly, not silently.
- A tag needs a hyphen and may not start with `vertique-`; use your own prefix.
- If your element needs another package's element (a table, a form), call that package's `register…()` from yours. The
  example's `registerReturns()` calls `registerTable()` for that reason.
- The `HTMLElementTagNameMap` entry is what gives `document.createElement('shop-returns')` its type, and what a manifest generator reads.

## 4 · What to export, and what to keep

| Export | Why |
| --- | --- |
| `register…()` | The one place a tag is defined. |
| The element class and its property interface | A host types its references. Give it no library type in the signature. |
| Event detail types | A host types its listeners. |
| Pure helpers (schema builders, formatters) | Testable and reusable without a DOM. |
| *Not* styles, private classes, rendering helpers | They are not API; exporting them freezes them. |

Reuse `sharedStyles()` (a list of native stylesheets) and the `--vq-*` tokens. Use no colour, font or size that is not a token or derived from one, and your
element follows the host's theme, mode, brand and direction for free ([Theme and brand](../use/5-theme-and-brand.md)).

## 5 · Build it

Build the package as an ES module that keeps the foundation packages (and `lit`, if you use it) external (the host's import map or bundler resolves
them), and emit declarations beside it. Use [`@vertique/ui-build`](../../packages/vertique-ui-build/README.md) for this step.
The [foundation build](../../tooling/build.mjs) shows how to supply the package and element configuration. Check the result with the same rules the foundation applies:

- every import in `dist` is a foundation package, `lit` (only when your elements use it) or a file in the same package;
- `dist/index.d.ts` references nothing that is not exported;
- importing `dist/index.js` in a clean page defines no element.

## 6 · A Java classpath pack

Include the generated `dist-java/` directory as a Maven resource. The jar then contains the following files.

```text
META-INF/vertique-ui/ui-returns/manifest.properties
META-INF/vertique-ui/ui-returns/index.js
```

```properties
format=1
name=ui-returns
version=0.1.0
coreMajor=0
requires=ui-core,ui-components
sha256.index.js=<hex sha-256 of index.js>
```

- **`name`** must equal the directory name. **`requires`** lists the pack slugs yours imports.
- **`sha256.<file>`** is one line per file. `UiAssets.of` rejects a file that is not listed, that differs, or that is missing.
- **`version` and `coreMajor` must match the foundation packs you serve it with.** The loader requires one version across the whole
  selection, so a third-party pack is released in step with the foundation until a wider compatibility rule exists. Say so in your
  own README.
- Generate the checksums in your build; never edit a manifest by hand.

An application then selects it like any other: `UiAssets.of("ui-core", "ui-components", "ui-returns")`. The loader reads and checks
it once at startup.

## What you should see

- A clean page that imports your module and nothing else defines no element until `registerReturns()` runs.
- `registerReturns(); registerReturns()` is harmless; a second class under `shop-returns` throws.
- With the pack on the classpath, `UiAssets.of(...)` starts and `mount.url("ui-returns", "index.js")` returns a content-hashed URL.

## Common mistakes

- **Bundling a foundation package, or `lit` when you use it, into your output.** Two copies cause subtle failures; keep them external.
- **Defining the element on import.** It breaks tree-shaking and makes tests order-dependent.
- **Deep imports** such as `@vertique/ui-core/src/context` can break on upgrade. Use the package exports.
- **A tag with no prefix of your own.** Collisions with another module are guaranteed eventually.

Next: [test, document and ship](3-test-document-ship.md).
