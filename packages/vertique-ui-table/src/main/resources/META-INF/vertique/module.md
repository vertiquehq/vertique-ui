# UI Table Module

> **Status:** Alpha
> **Package:** `@vertique/ui-table`
> **Artifact:** `dev.vertique:vertique-ui-table`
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

`vertique-table-filter`, `vertique-table-sort`, `vertique-table-page`, `vertique-table-columns` and `vertique-table-row-selected`
carry the person's request. The host loads the next result and sets the properties again; setting a property raises no event.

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
