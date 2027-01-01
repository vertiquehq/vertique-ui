# UI Table Module

> **Status:** Alpha
> **Package:** `@vertique/ui-table`
> **Artifact:** `dev.vertique.ui:vertique-ui-table`
> **Depends on:** `@vertique/ui-core`, `@vertique/ui-components`, `lit`

`<vertique-table>`: a table whose order, filters and paging belong to the server. The element renders the rows it is given and
reports what the person asks for.

---

## When To Use It

Use it for a list that a server pages with opaque cursors. It never sorts, filters or pages the data itself.

---

## Core Concepts

### Element

Call `registerTable()` once. Properties: `context`, `caption`, `columns`, `rows`, `rowKey`, `filters`, `filterValues`, `sort`,
`hasNext`, `hasPrevious`, `busy`, `selectable`, `selectedId`. A row type must be a `type` alias or otherwise assignable to a record.

### Events

Each event carries the person's request. The host loads the next result and sets the properties again; setting a property raises
no event. `VertiqueTableElementEventMap` names every event with its detail type.

| Event | Detail | Fires |
| --- | --- | --- |
| `vertique-table-filter` | `TableFilterDetail` | The person applies or clears the filters. |
| `vertique-table-sort` | `TableSortDetail` | The person activates a column heading. |
| `vertique-table-page` | `TablePageDetail` | The person asks for the next or previous page. |
| `vertique-table-columns` | `TableColumnsDetail` | The person shows or hides a column. |
| `vertique-table-row-selected` | `TableRowSelectedDetail` | The person opens a row of a `selectable` table. |

### Framework types

The package ships type-only entries, so a host needs no hand-written element declarations. Import the one for your framework once, anywhere in the project. The main entry never imports a framework.

```ts
import type {} from '@vertique/ui-table/react'   // React 19 JSX
import type {} from '@vertique/ui-table/vue'     // Vue 3.5: the tag's props and $emit events
import type {} from '@vertique/ui-table/svelte'  // Svelte 5: the tag's attributes and handlers
```

Each entry declares the tag for its framework. React types the JSX tag with the writable properties above and an `onvertique-table-sort` handler prop. Vue registers the tag in `GlobalComponents` with its props and `$emit` events, for Vue's template type checking. Svelte adds the tag's attributes and `on<event>` handlers, such as `onvertique-table-sort`, to `svelte/elements`. Each handler receives the typed event. Only the writable properties are accepted. A misspelled property or a wrong detail field fails to compile in React and in plain TypeScript.

Templates are type-checked in the build of this repository: React with `tsc`, Vue with `vue-tsc` and Svelte with `svelte-check`. The checks reject a misspelled property, a wrong value type and a wrong event detail field. For Vue, set `vueCompilerOptions.strictTemplates`; without it `vue-tsc` accepts unknown property names.

Plain pages get the same typing from the event map: `document.createElement('vertique-table').addEventListener('vertique-table-sort', event => event.detail.columnId)`. `VertiqueTableElementEventMap` names every event and its detail type.

Angular templates bind with `CUSTOM_ELEMENTS_SCHEMA`. With `strictTemplates`, `$event` in `(vertique-table-sort)="..."` is typed from the event map, so `$event.detail` has the declared fields and a wrong field fails `ngc`. Read the element through `viewChild.required<ElementRef<VertiqueTableElement>>('ref')` (or `@ViewChild`) for a typed element reference. Property bindings such as `[columns]="..."` are not checked under `CUSTOM_ELEMENTS_SCHEMA`: a misspelled or mistyped one compiles.

### Paging

The host keeps the cursors: a stack of server cursors makes "previous" work without the server offering it.

---

## Key Classes

| Name | Role |
| --- | --- |
| `registerTable`, `TABLE_TAG` | Defines `<vertique-table>` |
| `TableColumn`, `TableRow`, `TableFilter`, `TableSort` | Data types |
| `TableModel` | The model the element drives |

---

## Extension Points

- **Columns** with a render function per column.
- **Filters** as options the server understands.
- **Selection**, to drive a detail panel.

---

## Dependencies

`@vertique/ui-core`, `@vertique/ui-components`, `lit`. The build bundles `@tanstack/lit-table`.

---

## Common Mistakes

- **Sorting or filtering rows in the client.** The page would then lie about the whole result.
- **Using an `interface` for the row type.** It is not assignable to a record; use a `type` alias.
