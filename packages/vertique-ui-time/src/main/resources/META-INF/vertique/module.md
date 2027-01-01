# UI Time Module

> **Status:** Alpha
> **Package:** `@vertique/ui-time`
> **Artifact:** `dev.vertique.ui:vertique-ui-time`
> **Depends on:** `@vertique/ui-core`

Use the range types to keep the operator’s selection separate from the bounds sent to a list.
Both the root and `/range` entries are safe to import without a browser. This initial package
provides declarations only. Neither entry registers elements or installs a time provider.

```ts
import type { RangeInput, Selection } from '@vertique/ui-time/range'

const selection: Selection = { field: 'created', preset: '24h' }
const input: RangeInput = {
  selection, now: '2027-01-02T12:00:00Z', timeZone: 'UTC', firstDayOfWeek: 1
}
```

A `Day` is a calendar date. An `Instant` includes a UTC designator or offset. Keep up to six
fractional digits. `Bounds.from` is inclusive and `before` is exclusive. An absent side is open.
Elapsed and current calendar presets supply only a start. A fixed host limit still applies.
Reuse resolved bounds when paging. Sample the clock again when starting a new listing.

`TimeService` describes synchronous calculations after initialization. The optional
`TimeOptions.fallback` loads a compatible Temporal namespace for its host. The public types
require ES2023 and DOM declarations and do not require ambient Temporal types.
