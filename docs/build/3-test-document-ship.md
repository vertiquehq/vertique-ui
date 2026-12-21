# Build 3 · Test, document and ship

**Goal:** prove your view and module behave, show them in a catalogue story, check accessibility, and produce the packages.

**You need:** [Build 1](1-first-view.md) and [Build 2](2-component-module.md). The example's tests and the catalogue's stories are
the working references.

## 1 · Test the logic without a browser

Put behaviour in plain functions and in a fake server, and test those. The example's in-memory server is the pattern
([`shop.ts`](../../examples/standalone/src/shop.ts), [`shop.test.ts`](../../examples/standalone/src/shop.test.ts)):

```ts
import { describe, expect, it } from 'vitest'
import { createTransport } from '@vertique/ui-core/transport'
import { createShopServer, ROLES, SHOP } from './shop.js'

describe('approval', () => {
  it('approves once; a second approval is a conflict, never a repeat', async () => {
    const server = createShopServer({ actions: () => new Set(ROLES.manager) })
    const transport = createTransport(server.request)
    const approve = () =>
      transport.write({ operation: SHOP.approve, method: 'POST', path: '/shop/returns/r-1001/approve' }, 'applied')
    expect(await approve()).toMatchObject({ kind: 'applied' })
    expect(await approve()).toMatchObject({ kind: 'refused', problem: { status: 409 } })
  })
})
```

Test the rules a user would notice: the server refuses what the person may not do, a repeated write is refused, an answer for a
stale request is ignored, money stays an exact string. Run them with `pnpm test`.

Add [`@vertique/ui-testing`](../../packages/vertique-ui-testing/README.md) to your development dependencies.
The [theme test](../../examples/standalone/src/contrast.test.ts) checks both light and dark colours with
`failures(withOverrides(overrides))` from `@vertique/ui-testing/palette`. In Storybook, use `pseudo` from
`@vertique/ui-testing` to stretch labels before interpolation and spot clipping.

## 2 · Show it in the catalogue

A story gives your element a place to be seen in every state: loading, empty, error, forbidden, long text, narrow, right to left.
The catalogue's own harness is built with Lit, but the element under test is not: a plain DOM view mounts and is checked the same way.

- Mount through the catalogue's `staged()` helper, which provides the toolbar's theme, brand, direction, language and time zone, a
  persona with a role, the request log and the event recorder.
- Write one story per **state a person can be in**, not one per property.
- Add a `play` function that does what a person does and asserts what they would see: the dialog opens, the status changes, the
  forbidden button is absent.

See [`catalogue/stories/components.stories.ts`](../../catalogue/stories/components.stories.ts) and the *Authoring* stories.

## 3 · Check accessibility

The catalogue runs axe on every story. Beyond what a scanner finds, check by hand:

- **Keyboard.** Everything reachable and operable; focus visible; Escape closes a dialog and returns focus to what opened it.
- **Names.** Every control has a label from the element's own translation; icons that carry meaning have text.
- **Direction and language.** Switch to Arabic and to the pseudo language; nothing should clip, overlap or stay in English.
- **Motion and contrast.** `prefers-reduced-motion` respected; every text pair meets the ratio in both modes.

## 4 · Document

Give your module a README with: the one-line purpose; install; the `register…()` call; a ten-line example; the properties and
events; the actions it expects; the tokens it reads; and its compatibility with the foundation version. Keep examples as files
that are built and tested, so they cannot rot.

## 5 · Produce the packages

From the foundation workspace:

```sh
pnpm build            # compiles every package, its declarations and its classpath pack
pnpm pack:foundation  # one tarball per package, exactly what a registry would serve
pnpm test:consumer    # installs the tarballs into an empty project and builds it with nothing else
```

The clean-consumer check is the proof that matters: no path aliases, no workspace links, no sources. If a file is missing from a
tarball or an import leaves its package, that build fails. Run the same kind of check against your own module before you release it.

## What you should see

- `pnpm test` passes without a browser.
- Every state of your element appears in the catalogue and passes the accessibility scan.
- A tarball of your module installs into an empty project, registers, and renders.

## Common mistakes

- **Testing through the DOM what a function could answer.** Slow and brittle; keep rules in functions.
- **A story that only shows the happy state.** The empty, error and forbidden states are where defects live.
- **Releasing without the clean-consumer check.** Your workspace links hide missing files.
- **Editing a classpath manifest by hand.** Regenerate it, so the checksums match.
