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

Call `registerForm()` once. Properties: `context`, `schema`, `values`, `hints`, `fields`, `labels`, `renderer`, `identity`,
`noInput`, `expected`, `issues`, `disabled`, `dirty`. Methods: `validate()`, `reset()`, `confirmDiscard()`. Events:
`vertique-form-state`, `vertique-form-dirty`, `vertique-form-discarded`, `vertique-renderer-failed`.

### Exact values

`format: 'decimal'` keeps an amount as an exact string. A value is returned as the schema describes it, never rounded.

### Server problems

Pass the server's field errors as `issues` (pointer, type, arguments). The form shows them at the field and moves focus to the first.

### Field widgets

`createFieldRegistry` maps a schema shape to a widget. Register your own `FieldWidget` for a type (`integer`, for example) to
replace the default control; `createMoneyWidget` is the packaged example.

---

## Key Classes

| Name | Role |
| --- | --- |
| `registerForm`, `FormView`, `FormElement` | The element |
| `compileSchema`, `validateValue` | Schema compilation and validation without a DOM |
| `createFieldRegistry`, `WidgetHost`, `createMoneyWidget` | Field widgets |
| `humanize`, `FieldHint`, `HintMap` | Labels and hints |

---

## Extension Points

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
