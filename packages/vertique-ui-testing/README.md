# @vertique/ui-testing

Use this development dependency in tests and Storybook. It has no Java asset pack.
Install it with `npm install --save-dev @vertique/ui-testing`.

## Test a local build

Run `pnpm build && pnpm pack:foundation` in the workspace.
For a separate pnpm 10 project, copy the three tarballs listed below from
`target/npm` into the project root. Merge these entries into the root
`package.json` and run `pnpm install`. The overrides resolve the matching
transitive dependencies from the local files.

```json
{
  "devDependencies": {
    "@vertique/ui-testing": "file:./vertique-ui-testing-0.2.0.tgz"
  },
  "pnpm": {
    "overrides": {
      "@vertique/ui-design@0.2.0": "file:./vertique-ui-design-0.2.0.tgz",
      "@vertique/ui-core@0.2.0": "file:./vertique-ui-core-0.2.0.tgz"
    }
  }
}
```

## Check long labels

```ts
import { pseudo } from '@vertique/ui-testing'

pseudo('Save {name}') // '[Sávé {name} ··]'
```

Pass the English template to `pseudo` before interpolating values. It accents selected
letters and adds one dot per 2.5 letters, rounded up. It preserves everything inside
braces, including nested plural branches. Use real translations to check those branches.

## Mount a component in a story

```ts
import { deepAll, labelled, mount } from '@vertique/ui-testing/dom'

const save = mount('button', { textContent: 'Save' })
const group = labelled('Editor', save)
const buttons = deepAll(group, 'button')
```

Register custom elements before calling `mount`. It sets properties on the detached
element. Attach the returned node to your story. `deepAll` includes descendants in
open shadow roots. `labelled` gives the group an accessible name and its visible
label the CSS class `vq-story-label`.

## Check theme contrast

```ts
import { failures, withOverrides } from '@vertique/ui-testing/palette'

const palette = withOverrides({ primary: ['#b3440f', '#ee8a57'] })
const issues = failures(palette)
if (issues.length) throw new Error(issues.join('\n'))
```

Supply pairs of six-digit hex colours in light, dark order. Omitted tokens keep the
defaults from `@vertique/ui-design`. The checks cover the shared text pairs at 4.5:1
and focus and boundary pairs at 3:1. Test your rendered states and custom colour
combinations separately.

Use `readTokens(element, dark)` on a mounted component to inspect its computed
custom properties. `resolveToken` understands three- and six-digit hex colours and
`light-dark()` pairs of those colours. Other formats resolve to `undefined`.
`CONTRAST_PAIRS` lists the labelled examples shown in the catalogue. The automated
`failures` check covers the wider set in `textPairs` and `indicatorPairs`.
