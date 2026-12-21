# Standalone example

A small, complete application on the public packages: a shop-returns console. It has a table of returns the server pages and
filters, a detail panel, an approve action behind a confirmation, a generated form for opening a return, roles with different
rights, two themes, three languages and a session that ends. The server is in memory, so it needs nothing else.

```sh
pnpm install                              # once, from the repository root
pnpm build            # compile the runtime packages and test helpers
pnpm --filter @vertique/example dev       # http://localhost:5173
pnpm --filter @vertique/example build     # static files in dist/
pnpm --filter @vertique/example preview
pnpm --filter @vertique/example test      # server rules and theme contrast
```

## Try

1. Open the page as **manager**. Select a return, approve it, and watch the status change.
2. Switch to **clerk** (read and create). The Approve button disappears, and the server would refuse it anyway.
3. Switch the **theme** to Ember and the **mode** to dark. Switch the **language**.
4. Open a return with the amount `abc` and read what the form says; leave a field empty and send it.
5. Copy the address of a selected return and open it in a new tab: the same return is selected.

## Files

| File | Role |
| --- | --- |
| `src/main.ts` | The host: context, console, routing, controls, session end |
| `src/shop.ts` | The in-memory server. A real application replaces it with its own request handler |
| `src/returns-element.ts`, `src/returns.ts` | The list-and-detail element (written with Lit through `withUiContext(LitElement, …)`) and the view that mounts it |
| `src/open-return.ts`, `src/quantity-widget.ts` | A generated form and a custom field widget |
| `src/theme-ember.css`, `src/page.css` | A complete alternate theme and the page layout |
| `index.html` | One element and one script; no inline script or style |

The page is built to run under a strict content security policy (`default-src 'self'`), and the build keeps `light-dark()` by
setting the Vite `cssTarget` as the [theme guide](../../docs/use/5-theme-and-brand.md) says.

Read it next to [Use 1 · Your first application](../../docs/use/1-first-application.md).
