# UI Forms Module

> **Status:** Alpha
> **Package:** `@vertique/ui-forms`
> **Artifact:** `dev.vertique.ui:vertique-ui-forms`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-components`, `@vertique/ui-time`, `lit`

`<vertique-form>`: an accessible, validated form generated from a JSON Schema, with hints for labels and widgets.

---

## When To Use It

Use it when a server describes what it needs (a command's schema) and the page should not hand-write each field.

---

## Core Concepts

### Hand-built filters

For a custom layout, describe each visible field with a `FilterControl`. Declare all query
parameters and JSON pointers it owns, including both names for a range. Supply a focus
callback that reveals the field if it is collapsed. Use distinct ids for every mounted bar.

```ts
import type { FilterControl } from '@vertique/ui-forms'

function created(input: HTMLButtonElement): FilterControl {
  return {
    id: input.id, label: 'Created', parameters: ['createdFrom', 'createdBefore'],
    pointers: ['/createdFrom', '/createdBefore'], focus: () => input.focus()
  }
}
```

`FilterOptions` combines these fields with the host context, schema and optional typed
validators. `FilterController` describes scoped validation, clearing issues and reading
`FilterBinding` and `SummaryEntry` snapshots. Create one controller per bar and supply a bounded
JSON schema with an object root. Use distinct nodes for each property. Schema patterns stay inert.
Use trusted synchronous validators for constraints such as ordered endpoints.

```ts
import { createFilterController } from '@vertique/ui-forms'

const filters = createFilterController({ context, schema, controls: [created(button)] })
const controlId = button.id
const { ids } = filters.bindings(controlId)
button.id = ids.input
button.setAttribute('aria-describedby', ids.description + ' ' + ids.error)
function apply() {
  const values = readFilters()
  const valid = filters.validate(values)
  renderFeedback(filters.bindings(controlId), filters.summary())
  if (valid) submit(values)
  else if (filters.bindings(controlId).invalid) filters.focusFirstInvalid()
  else summaryElement.focus()
}
```

Call `clear()` on edit and reset. Validate one control only when focus leaves the entire group,
including any popover. Render its messages as text and update `aria-invalid` on the editable input.
On Apply validate the full bar, including each custom control's native validity. Link matched
summary entries to controls and leave unmatched feedback in the focusable summary.
Re-read snapshots on locale changes. The controller does not subscribe or own the context.

For a current decoded 400 call `applyIssues(problem)`. Match query parameters separately from
body pointers. Pass `binding.issues` to a composite control to preserve each parameter name.
Never display wire prose. Track the applied request token separately from a draft revision.
An edit, even one later reverted, prevents old feedback from binding. Allow the current read to
finish without moving focus. A retry or page cannot reattach an edited draft. Check session
identity and handle access revocation before ignoring stale responses.

### Element

Call `registerForm()` once. Properties: `context`, `schema`, `values`, `hints`, `fieldModes`, `fields`, `labels`, `renderer`, `identity`,
`noInput`, `expected`, `issues`, `disabled`, `dirty`. Methods: `validate()`, `reset()`, `confirmDiscard()`. `dirty` is read-only.

### Events

Every event bubbles and crosses shadow boundaries. `FormElementEventMap` names them with their detail types.

| Event | Detail | Fires |
| --- | --- | --- |
| `vertique-form-dirty` | `FormDirtyDetail` (`{ dirty: boolean }`) | When `dirty` flips. |
| `vertique-form-state` | `FormStateDetail` (`{ state: FormState }`) | When the inputs change and the draft is rebuilt. |
| `vertique-form-discarded` | `FormDiscardedDetail` (`{}`) | When new inputs replace a draft with unsaved changes. |
| `vertique-renderer-failed` | `unknown` | When the application renderer throws. A form definition made with `createFormElement` supplies the detail. |

### Framework types

The package ships type-only entries, so a host needs no hand-written element declarations. Import the one for your framework once, anywhere in the project. The main entry never imports a framework.

```ts
import type {} from '@vertique/ui-forms/react'   // React 19 JSX
import type {} from '@vertique/ui-forms/vue'     // Vue 3.5: the tag's props and $emit events
import type {} from '@vertique/ui-forms/svelte'  // Svelte 5: the tag's attributes and handlers
```

Each entry declares the tag for its framework. React types the JSX tag with the writable properties above and an `onvertique-form-dirty` handler prop. Vue registers the tag in `GlobalComponents` with its props and `$emit` events, for Vue's template type checking. Svelte adds the tag's attributes and `on<event>` handlers, such as `onvertique-form-dirty`, to `svelte/elements`. Each handler receives the typed event. Only the writable properties are accepted; `dirty` is read-only, so binding it is a compile error. A misspelled property or a wrong detail field fails to compile in React and in plain TypeScript.

Templates are type-checked in the build of this repository: React with `tsc`, Vue with `vue-tsc` and Svelte with `svelte-check`. The checks reject a misspelled property, a wrong value type, a read-only property and a wrong event detail field. For Vue, set `vueCompilerOptions.strictTemplates`; without it `vue-tsc` accepts unknown property names.

Plain pages get the same typing from the event map: `document.createElement('vertique-form').addEventListener('vertique-form-dirty', event => event.detail.dirty)`. `FormElementEventMap` names every event and its detail type.

Angular templates bind with `CUSTOM_ELEMENTS_SCHEMA`. With `strictTemplates`, `$event` in `(vertique-form-dirty)="..."` is typed from the event map, so `$event.detail` has the declared fields and a wrong field fails `ngc`. Read the element through `viewChild.required<ElementRef<FormElement>>('ref')` (or `@ViewChild`) for a typed element reference. Property bindings such as `[schema]="..."` are not checked under `CUSTOM_ELEMENTS_SCHEMA`: a misspelled or mistyped one compiles.

### Date fields

A string with `format: 'date'` or `format: 'date-time'` gets an editor and calendar by default.
Compatible registered widgets still win. Enums use the existing choices. Read-only values
stay read-only. Only opening a chooser loads the calendar. Typing still works after a download failure.

Pass the locale returned by `service.withLocale(hostLocale)` to the UI context when providing
a Temporal fallback. The host owns the original locale. Without civil support, forms explain
the limitation and keep the native date input and zone-required ISO timestamp input.
Timestamps outside the editor's range, including leap seconds and nanosecond precision,
also stay in ISO text. Existing schema constraints still apply.

Type a date as YYYY-MM-DD or a local timestamp as YYYY-MM-DDTHH:mm with optional seconds
and up to six fractional digits. The editor uses the context's zone. Changing zones updates
the display while preserving the instant. Unedited wire values keep their original spelling.
Invalid drafts remain visible and block submission. Correcting a draft to its original value
clears the dirty flag. Clearing an optional value selects the absent mode.

### Exact values

`format: 'decimal'` keeps an amount as an exact string. A value is returned as the schema describes it, never rounded.

### Server problems

Pass the server's field errors as `issues` (pointer, type, arguments). For both local validation and server issues, the form shows each matched error once beside its editable field and focuses the first invalid control.
The summary keeps errors without a matching control, errors on supplied values and errors for custom renderers.

### Values the application supplies

`fieldModes` marks fields by JSON Pointer, with `*` for a row index: `readonly` shows the prefilled value without
editing, `hidden` keeps it out of sight, and both stay in the validated value. `excluded` leaves the field out of the
value and its checks, for the application to add before sending. The strictest mode on a field or on anything
containing it applies; an unknown mode counts as `readonly`. Widgets, renderers, absent or null choices and row
controls cannot change a supplied value, so an array holding one keeps its rows. Problems on hidden values stay in the
summary. A change of modes keeps the draft.

### Field widgets

`createFieldRegistry` maps a schema shape to a widget. Register your own `FieldWidget` for a type (`integer`, for example) to
replace the default control; `createMoneyWidget` is the packaged example.

---

## Key Classes

| Name | Role |
| --- | --- |
| `registerForm`, `FormElement` | Registration and the native element contract |
| `createFormElement`, `FormDefinition`, `FormBinding`, `FormInput` | Host-defined inputs and messages |
| `formStyles()` | Native stylesheets for editors and read-only views |
| `compileSchema`, `validateValue` | Schema compilation and validation in memory. The package types require DOM declarations |
| `createFieldRegistry`, `WidgetHost`, `createMoneyWidget` | Field widgets |
| `humanize`, `FieldHint`, `HintMap` | Labels and hints |
| `FieldMode`, `FieldModes` | Values the application supplies |

---

## Extension Points

Use `createFormElement` to bind a form to your own data model. It replaces the former `FormView` subclass API.
Define the constructor once, then register it with the host's chosen tag. The implementation renderer stays private.

```ts
import { defineElement } from '@vertique/ui-core'
import { createFormElement } from '@vertique/ui-forms'

const LabelEditor = createFormElement<{ item?: { id: string, name: string } }>({
  properties: ['item'],
  bind: host => ({
    input: () => ({
      schema: host.schema,
      identity: host.item?.id,
      values: { name: host.item?.name },
    }),
  }),
})
defineElement('shop-label-editor', LabelEditor)
```

The binding belongs to one element. Read the latest properties inside `input()`. Keep registry and renderer objects stable between reads.
Extra properties have no attributes. Assign the schema and item as properties before mounting.
The optional `message(descriptor)` hook receives each built-in message descriptor and may return another one, for example to reword a heading; keep the id and the catalogues still translate it. Return nothing to keep the built-in message.
Use `rendererFailureDetail` to identify a failed custom renderer without disclosing field values.
For read-only content, adopt `formStyles()` after the shared component sheets and reuse the field widgets in display mode.

- **Field widgets** per type or per field.
- **Hints** for labels, help text, order and widget choice.
- **Labels** for translations.

---

## Dependencies

`@vertique/ui-core`, `@vertique/ui-components`, `@vertique/ui-time`, `lit`. Unsupported schema keywords are reported, never silently ignored.

---

## Common Mistakes

- **Parsing an amount to a number.** Keep decimals as strings.
- **Ignoring `issues` after a 422.** The person then sees a rejected form with no reason.
- **Trusting a hidden or read-only value on the server.** It is still in the page and in the value. Derive or verify
  values such as the tenant or the acting user on the server.
- **Putting field modes in hints.** Hints may come from a server projection and never hide or lock a field; set
  `fieldModes` from the application's own code.
