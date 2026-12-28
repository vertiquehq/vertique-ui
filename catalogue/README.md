# Catalogue

The Storybook for the Vertique UI packages: every element in every state a person can meet, with the toolbar controls an
application has to survive.

```sh
pnpm install                      # once, from the repository root
pnpm build            # compile the runtime packages and test helpers
pnpm storybook                    # http://localhost:6006
pnpm --filter @vertique/catalogue build    # a static site in storybook-static/
pnpm --filter @vertique/catalogue test     # inventory and documentation checks
```

## What is in it

| Section | Shows |
| --- | --- |
| **Start here** | Install, and where each package fits |
| **Foundations** | Tokens read live from the page, themes side by side in light and dark, icons |
| **Components** | A view on the base element: manager, clerk, no access, shop unavailable, loading, narrow, confirmation |
| **Table** | Populated, sort as a request, filters, paging, busy, empty, long text, narrow |
| **Forms** | Empty, prefilled, server problems, disabled, unsupported schema, hints, localized, a custom field widget |
| **Console** | Manager, clerk, no access, deep link, adding and removing a module, switching person |
| **Authoring** | Two views of your own in one console |

The *Theming* and *Localization* pages explain how to theme and translate.

## Toolbar

- **Theme** and **Brand** change the tokens under the stage.
- **Mode** switches light, dark and system.
- **Language** (English, Finnish, Arabic and a pseudo language), **direction** and **time zone**.
- Each story has a **persona** (for example *clerk* or *manager*) whose server decides every request, a **request log** and an
  **event recorder**, so you can see what an element asked for and what it announced.

## How it is built

- Stories import the packages by their public names, and the shop from the [example](../examples/standalone/README.md); nothing
  reaches into a package's source.
- `src/stage.ts` is the one helper that builds a stage. Use `staged()` for your own stories.
- Every story is scanned by axe with the WCAG 2.2 AA rules; a violation fails the story.
- A story's `play` function does what a person does and asserts what they would see.
