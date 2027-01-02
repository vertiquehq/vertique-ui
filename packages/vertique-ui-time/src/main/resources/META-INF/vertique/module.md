# UI Time Module

> **Status:** Alpha
> **Package:** `@vertique/ui-time`
> **Artifact:** `dev.vertique.ui:vertique-ui-time`
> **Depends on:** `@vertique/ui-core`, `lit`

Use the range types to keep the operator’s selection separate from the bounds sent to a list.
Both the root and `/range` entries are safe to import without a browser. Neither entry registers elements or installs a time provider.

```ts
import { createTimeService, timeFor, weekStart, type RangeInput, type Selection } from '@vertique/ui-time/range'

// The host installs the optional provider and owns hostLocale and its disposal.
const time = await createTimeService({
  fallback: async () => (await import('temporal-polyfill/implementation')).Temporal
}).catch(() => {
  showLocalizedTimeWarning()
  return timeFor(hostLocale)
})
const locale = time.withLocale(hostLocale)
const selection: Selection = { field: 'created', preset: '24h' }
const input: RangeInput = {
  selection, now: '2027-01-02T12:00:00Z', timeZone: locale.timeZone, firstDayOfWeek: weekStart(locale)
}
const result = time.resolveRange(input)
if (result.ok) list(result.range)
```

A `Day` is a calendar date. An `Instant` includes a UTC designator or offset. Keep up to six
fractional digits. `Bounds.from` is inclusive and `before` is exclusive. An absent side is open.
Elapsed and current calendar presets supply only a start. A fixed host limit still applies.
Reuse resolved bounds when paging. Sample the clock again when starting a new listing.

`TimeService` describes synchronous calculations after initialization. The optional
`TimeOptions.fallback` loads a compatible Temporal namespace for its host. The public types
require ES2023 and DOM declarations and do not require ambient Temporal types.

Initialize once before mounting. Native Temporal wins. Without a compatible native namespace,
the factory invokes the optional loader once and rejects with `TimeConfigurationError` on failure.
Pass the **returned locale** to the UI context. Passing the original loses the fallback on older
engines. The facade forwards locale updates and subscriptions. It never changes globals.
Without civil support, `timeFor` still supports exact Custom instants, elapsed durations and Any.
A failed resolution must block submission. Never treat it as an unrestricted search.

`wallTime` converts an instant to local time. `toInstant` accepts a date, T and a 24-hour time
with optional seconds. An overlap uses the earlier instant. A gap moves forward by the offset
change. Retain untouched instants separately. Both methods return `undefined` on invalid or
unavailable conversion. Wire timestamps require seconds and Z or an offset up to ±18:00.
UTC years must fall between 0001 and 9999. Calendar periods use the configured zone and
the ISO weekday returned by `weekStart`. An explicit weekday from 1 through 7 overrides locale data.

## Inline calendar

```ts
import { registerCalendar } from '@vertique/ui-time'

await registerCalendar()
const calendar = document.createElement('vertique-calendar')
calendar.context = { locale }
calendar.mode = 'range'
calendar.min = '2027-01-01'
calendar.value = { start: '2027-01-31' }
calendar.addEventListener('vertique-range-change', event => showDays(event.detail))
container.append(calendar)
calendar.focus()
```

Registration loads the calendar on demand and is safe to repeat. The default single mode emits
`vertique-date-change` with `{ value }`. Range mode emits `vertique-range-start` with `{ start }`,
then `vertique-range-change` with ordered, inclusive `{ start, end }`. Programmatic updates are silent.
Only endpoints must satisfy `min`, `max` and `isDateDisallowed(day)`. Pass `today` to override
the current date in the locale's zone. Pass the same ISO `firstDayOfWeek` as the listing.

Range mode shows two months from 640 CSS pixels of available width. Arrow keys move by day or
week, Home and End reach week edges, Page Up and Page Down change month, and Shift changes
the step to a year. Enter or Space selects. Disallowed days remain reachable. Without civil
support the calendar explains why editing is unavailable. The Lit port includes the Cally MIT
notice in both distribution formats.

## Standalone fields

```ts
import { registerDateField, registerDateTimeField } from '@vertique/ui-time'

registerDateField()
registerDateTimeField()
const at = document.createElement('vertique-date-time-field')
Object.assign(at, {
  context, name: 'appointment', label: 'Appointment time', required: true,
  defaultValue: '2027-01-01T10:30:00.123456Z'
})
form.append(at)
```

Use `vertique-date-field` for an ISO date and `vertique-date-time-field` for an instant.
Type a local date and time separated by T. The latter uses the context's zone and submits
the exact instant. A zone change keeps the instant, while a date stays unchanged. Calendar
selection keeps an existing time or uses midnight. An unavailable calendar download leaves
typing enabled. The reload action refreshes the entire page and may discard unsaved changes.

Assign `value` for a live update and `defaultValue` for native reset. The `value` attribute
sets the default. `input` reports edits and `change` reports valid commits. Programmatic
updates emit neither event. Set `help` for instructions or `error` to block submission with
an external message. Form validation fails on bad input, missing required values or unavailable
civil time. Invalid and disabled fields are absent from `FormData`. An empty optional field
submits an empty string.

## Filter an interval

```ts
import { registerTimeRangePicker } from '@vertique/ui-time'

registerTimeRangePicker()
const picker = document.createElement('vertique-time-range-picker')
picker.context = context
picker.fields = [{ key: 'created', label: 'Created', from: 'createdFrom', before: 'createdBefore' }]
picker.addEventListener('vertique-time-range-change', ({ detail }) => Object.assign(picker, detail))
picker.addEventListener('vertique-time-zone-change', ({ detail }) => void context.locale.update(detail))
bar.append(picker)
```

Reflect the selection and the effective preview bounds. The control never sends a request.
Supply multiple fields to switch dimensions, or mount separate pickers to combine filters.
Use `fixedBounds` keyed by field for permanent constraints. A switch starts at `defaultPreset`
(`24h` by default). For an unrestricted option set `anyTime` and include any additional
elapsed choices in `presets`, for example `['24h', { key: '30d', label: 'Last 30 days', minutes: 43200 }, 'custom']`.

Only Custom loads the calendar. A date alone includes the full end day. A typed end time
is exclusive. Blank sides stay open. Restored instants retain microseconds and their position in
an overlap until edited. Apply `min` and `max` as inclusive dates, with today as the default maximum.
One configured zone hides the switch. Update the shared locale to accept a requested zone.
Without civil time support you can still replay exact bounds and select elapsed windows or Any.

Check `checkValidity()` on outer submission and in capture on the Apply button's pointerdown.
Prevent submission and light dismissal on failure. Commit or cancel a pending edit first.
Resolve all staged selections against one fresh listing clock using the same week start and
constraints. Keep the resolved bounds for paging. Supply `issues` by the field's parameter
names for inline errors. Escape and Cancel restore focus. Moving outside discards edits.
