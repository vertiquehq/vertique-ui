# UI Forms Module

> **Status:** Alpha
> **Package:** `@vertique/ui-forms`
> **Artifact:** `dev.vertique:vertique-ui-forms`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-components`, `lit`

`<vertique-form>`: an accessible, validated form generated from a JSON Schema, with hints for labels and widgets.

---

## When To Use It

Use it when a server describes what it needs (a command's schema) and the page should not hand-write each field.

---

## Core Concepts

### Element

Call `registerForm()` once. Properties: `context`, `schema`, `values`, `hints`, `fieldModes`, `fields`, `labels`, `renderer`, `identity`,
`noInput`, `expected`, `issues`, `disabled`, `dirty`. Methods: `validate()`, `reset()`, `confirmDiscard()`. Events:
`vertique-form-state`, `vertique-form-dirty`, `vertique-form-discarded`, `vertique-renderer-failed`.

### Exact values

`format: 'decimal'` keeps an amount as an exact string. A value is returned as the schema describes it, never rounded.

### Server problems

Pass the server's field errors as `issues` (pointer, type, arguments). The form shows them at the field and moves focus to the first.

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
The optional `message` hook maps each key and its English fallback before translation.
Use `rendererFailureDetail` to identify a failed custom renderer without disclosing field values.
For read-only content, adopt `formStyles()` after the shared component sheets and reuse the field widgets in display mode.

- **Field widgets** per type or per field.
- **Hints** for labels, help text, order and widget choice.
- **Labels** for translations.

---

## Dependencies

`@vertique/ui-core`, `@vertique/ui-components`, `lit`. Unsupported schema keywords are reported, never silently ignored.

---

## Common Mistakes

- **Parsing an amount to a number.** Keep decimals as strings.
- **Ignoring `issues` after a 422.** The person then sees a rejected form with no reason.
- **Trusting a hidden or read-only value on the server.** It is still in the page and in the value. Derive or verify
  values such as the tenant or the acting user on the server.
- **Putting field modes in hints.** Hints may come from a server projection and never hide or lock a field; set
  `fieldModes` from the application's own code.
