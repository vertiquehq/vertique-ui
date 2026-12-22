# Use 2 · Forms and tables

**Goal:** a generated form that returns the exact value, and a table that shows exactly the rows your server ordered.

Both elements follow the same rule: **they edit or show data, and your application owns the rest.** The form does not submit;
the table does not sort, filter or page. Your client sends the requests and the server owns queries, order and cursors.

The code below is [`open-return.ts`](../../examples/standalone/src/open-return.ts) and
[`returns-element.ts`](../../examples/standalone/src/returns-element.ts). The catalogue shows
[every state of the form](../../catalogue/stories/forms.stories.ts) and [of the table](../../catalogue/stories/table.stories.ts).

## Embed both elements in an existing application

The [shared example data](../../tests/frameworks/src/data.ts) registers both elements before the host renders.
The host supplies objects as properties and listens for `vertique-table-row-selected`. It sets `selectedId` and
the editor's `values` from the chosen row. The editor reports changes through `vertique-form-dirty`.
Call `validate()` on the element to read the draft. In a real editor, call `confirmDiscard()` before
replacing a dirty draft and keep the current selection if the user declines.

| Standalone host | How the example binds the elements |
| --- | --- |
| [Plain HTML and TypeScript](../../tests/frameworks/src/plain.ts) | Assign properties on the element and listen with `addEventListener`. |
| [React 19](../../tests/frameworks/src/react.tsx) | Import the `./react` type entries, pass object props and use a ref for validation. |
| [Vue 3](../../tests/frameworks/src/Editor.vue) | Mark the tags as custom elements in the [build](../../tests/frameworks/build.mjs) and use `.prop` bindings. Import the `./vue` entries to declare the tags' props and `$emit` events. |
| [Angular](../../tests/frameworks/src/angular.ts) | Enable `CUSTOM_ELEMENTS_SCHEMA`, bind properties and events in the template and read the element through `viewChild`. |
| [Svelte 5](../../tests/frameworks/src/Editor.svelte) | Pass properties directly and use `bind:this` for validation. Import the `./svelte` entries to declare the tags' attributes and handlers. |

The [shared browser tests](../../tests/frameworks.spec.ts) run these five examples against packaged files with the console removed.

### Typed elements in each framework

Each package ships type-only entries (`@vertique/ui-forms/react`, `/vue`, `/svelte`, and the same for `ui-table` and `ui-console`). Import the one for your framework once and the elements are typed with no hand-written declarations: the writable properties are accepted, read-only ones are rejected, and every event has a detail type. The main entry never imports a framework.

```ts
import type {} from '@vertique/ui-forms/react'
import type {} from '@vertique/ui-table/react'
```

- **React 19** types the JSX tags. `onvertique-form-dirty={event => event.detail.dirty}` gets a `boolean`; `dirty={true}` and a misspelled property fail to compile.
- **Vue 3.5** registers each tag in `GlobalComponents` with its props and `$emit` events, for Vue's template type checking. Listen with `@vertique-form-dirty`. Set `vueCompilerOptions.strictTemplates` so `vue-tsc` rejects unknown property names.
- **Svelte 5** adds each tag's attributes and `on<event>` handlers, such as `onvertique-form-dirty`, to `svelte/elements`. `svelte-check` rejects a misspelled property, a wrong value type, `dirty` and a wrong detail field.
- **Plain TypeScript** needs no extra import: `addEventListener('vertique-form-dirty', event => event.detail.dirty)` is typed through the global event map, and `validate()` returns `Promise<FormValidation>`.
- **Angular** binds with `CUSTOM_ELEMENTS_SCHEMA`. With `strictTemplates`, `$event` in `(vertique-form-dirty)="..."` is typed from the event map, and `viewChild.required<ElementRef<FormElement>>('editor')` gives a typed element. Property bindings such as `[schema]="..."` are not checked under `CUSTOM_ELEMENTS_SCHEMA`.

The [typed assertions](../../tests/frameworks/src/typed-bindings.ts) check the React, plain TypeScript, Vue props and `$emit`, and Svelte attribute types. The build also type-checks the example templates: React with `tsc`, [Vue](../../tests/frameworks/src/Editor.vue) with `vue-tsc`, [Svelte](../../tests/frameworks/src/Editor.svelte) with `svelte-check` and Angular with `ngc`. Negative fixtures must fail on a misspelled property, a wrong value type, a read-only property and a wrong event detail field.

## The form: `<vertique-form>`

```ts
import { registerForm } from '@vertique/ui-forms'
registerForm()

const form = document.createElement('vertique-form')
form.context = context
form.schema = {
  type: 'object',
  required: ['customer', 'amount'],
  properties: {
    customer: { type: 'string', title: 'Customer', minLength: 1, maxLength: 80 },
    amount: { type: 'string', format: 'decimal', title: 'Refund amount' },
    currency: { type: 'string', title: 'Currency', enum: ['EUR', 'USD', 'SEK'] }
  }
}
form.hints = { '/amount': { placeholder: '24.90', order: 2 } }
```

| Property | Meaning |
| --- | --- |
| `schema` | The JSON Schema of the value. A supported subset is rendered; anything outside it is explained and blocks submission |
| `values` | Prefill. A change starts a new draft |
| `hints` | Display only, keyed by JSON Pointer: `label`, `description`, `placeholder`, `group`, `order`, `widget`. Hints never change validation |
| `fieldModes` | Values your application supplies, keyed by JSON Pointer: `readonly`, `hidden` or `excluded`. See below |
| `issues` | Field problems from your server, shown beside their fields |
| `disabled` | The whole form, never half |
| `fields`, `labels`, `renderer` | Custom widgets, business labels and a trusted renderer: see [Build 3](../build/3-test-document-ship.md) |

### Supply values the person does not enter

Your application often knows part of the value already: the tenant, the signed-in user, a fixed country. Keep the
schema as it is and mark those fields. The same schema then serves create, edit and review screens.

```ts
form.values = { tenant: currentTenant.id, country: 'FI' }
form.fieldModes = {
  '/tenant': 'hidden',        // not shown, submitted from values
  '/country': 'readonly',     // shown, not editable, submitted from values
  '/createdBy': 'excluded',   // not shown, not submitted, not required: add it before sending
  '/lines/*/sku': 'readonly'  // `*` matches every row
}
```

| Mode | Shown | Editable | In `validate()`'s value |
| --- | --- | --- | --- |
| `editable` (default) | Yes | Yes | Yes |
| `readonly` | Yes | No | Yes, from `values` |
| `hidden` | No | No | Yes, from `values` |
| `excluded` | No | No | No |

- **The strictest mode wins.** A mode on an object or array covers everything inside it. An unknown mode counts as
  `readonly`, so a typo never makes a field editable.
- **Nothing can change a supplied value.** An object or array holding a read-only or hidden value has no absent or null
  choice, and such an array has no add, remove or move buttons. Widgets on a read-only field show the value only. A
  renderer's `update` is refused for a supplied field and for anything that contains one. Without a supported schema
  the form cannot tell which part is supplied, so a renderer cannot set the value at all while such modes are set.
- **Problems the person cannot fix stay in the summary.** A missing hidden value or a server problem on it blocks
  submission and says the application supplies it. Fix it in your code, not in the form.
- **Hidden is not secret.** The value is in the page and in the request. The server must derive or verify the tenant,
  the acting user and anything else it trusts.
- **Changing modes keeps the draft.** Setting `fieldModes` again re-renders the form without discarding what was typed.

### Submit it yourself

```ts
const checked = await form.validate()           // focuses the first problem when invalid
if (!checked.valid) return
const result = await context.transport.write(
  { operation: 'shop.returns.create', method: 'POST', path: '/shop/returns', body: JSON.stringify(checked.value) },
  'applied'
)
```

- **Decimals stay exact.** `format: 'decimal'` returns a string, so `129.90` never becomes `129.9` on the way.
- **`write` never repeats itself.** Its result is `applied`, `accepted`, `refused`, `unknown` or `cancelledBeforeDispatch`.
  `unknown` means the answer was lost: read the resource before trying again.
- **Put the server's field problems back.** A `refused` result with `problem.errors` goes straight onto the form:

```ts
if (result.kind === 'refused' && result.problem.errors) form.issues = result.problem.errors
```

Each error is `{ pointer, type, args }`. The form chooses the message from `type` and checked `args` only: the server's own
prose is never shown. Editing a field clears its problem.

Other members: `form.reset()`, `form.dirty`, and `await form.confirmDiscard()` before you replace a form that holds an edited draft.
Events: `vertique-form-state`, `vertique-form-dirty`, `vertique-form-discarded`.

## The table: `<vertique-table>`

```ts
import { registerTable } from '@vertique/ui-table'
registerTable()

const table = document.createElement('vertique-table')
table.context = context
table.caption = 'Returns'                       // required: the accessible name
table.columns = [
  { id: 'item', label: 'Item', alwaysShown: true },
  { id: 'amount', label: 'Amount', numeric: true, sortable: true }
]
table.rows = page.items                          // in the order the server sent them
table.hasNext = page.nextCursor !== undefined
table.selectable = true
```

| Event | Detail | What your code does |
| --- | --- | --- |
| `vertique-table-filter` | `{ values }` | Request the filtered page, then assign the rows. Set `filterValues` to what you applied |
| `vertique-table-sort` | `{ columnId, direction }` | Ask the server for that order. The table reorders nothing itself |
| `vertique-table-page` | `{ direction: 'next' \| 'previous' }` | Request the next or previous page with the cursor **you** hold |
| `vertique-table-row-selected` | `{ rowId, row }` | Open the row: navigate, or set `selectedId` |
| `vertique-table-columns` | `{ shown }` | Remember the person's column choice if you want to |

- **The server owns the cursor.** The example keeps a stack of the cursors the server issued and replays them for *previous*.
  The table never sees one.
- **Set `busy`** while you load. The table keeps its rows, marks itself busy and ignores paging requests.
- **A row is a plain record.** Declare it as a TypeScript `type`, not an `interface`, so it is assignable to a record.
- **A cell is text.** Use a column's `cell` function to format a value; it is drawn as text, never as markup.
- **Ignore a stale answer.** The `ticket()` method that `withUiContext` adds marks a request stale when a newer one starts or the context changes, so
  a slow first page can never overwrite a fast second page.

## Check it

1. Open **Open a return**, press *Open return* with nothing filled in: focus moves to the first problem and nothing is sent.
2. Enter `abc` as the amount: the form says "Enter a decimal number." and sends nothing. The shop answers the same rule with
   HTTP 422 if you bypass the form: that is the problem document the form turns into field messages.
3. In **Returns**, filter by *Approved*, then press *Next* and *Previous*: the request log shows the cursor the shop issued.

## Common mistakes

- **Sorting or slicing `rows` in the browser.** It breaks the server's order and paging. Ask the server.
- **Reading `form.value`.** There is none: call `validate()` and use `checked.value`.
- **Passing `amount` as a JavaScript number.** Money belongs in a decimal string.
