# Use 5 · Theme and brand

**Goal:** make every element, the console and its dialogs look like your product, in light, dark and system mode, by setting a
handful of CSS properties in one place.

The default theme is the Vertique look: cool grays, one blue, Inter for text, Schibsted Grotesk for headings and JetBrains Mono
for identifiers. You change it by setting `--vq-theme-*` properties on any ancestor. There is no theme object, no build step and
no component to wrap. The complete alternate theme below is the file
[`theme-ember.css`](../../examples/standalone/src/theme-ember.css), and a [test](../../examples/standalone/src/contrast.test.ts)
measures every pair in it.

## How it works

- Every element reads `--vq-<token>` values that it declares for itself as `var(--vq-theme-<token>, <default>)`. Setting
  `--vq-theme-<token>` on any ancestor replaces the default for everything below it.
- **Scope is the element you choose.** Set the properties on `:root` for the whole page, on one wrapper for one region, or on
  `vertique-console` for the console alone.
- **Dialogs follow the same scope.** The confirmation dialog and the console's search and save dialogs mount inside the element
  that opened them, so they inherit from the same ancestors.
- **Mode is separate from theme.** Every default is a `light-dark()` pair, and so is every override you write. The pair resolves
  where the colour is used, from the `color-scheme` that reaches it. Your theme sets colours, not the mode.

## 1 · Write the theme

Give each colour a light value and a dark value. Scope it with an attribute so it applies only where you ask for it.

```css
[data-brand='ember'] {
  --vq-theme-bg: light-dark(#faf8f5, #16110e);
  --vq-theme-panel: light-dark(#ffffff, #201914);
  --vq-theme-soft: light-dark(#f3eee8, #2b221c);
  --vq-theme-ink: light-dark(#231a14, #f4ede6);
  --vq-theme-muted: light-dark(#5c4f46, #c4b6aa);
  --vq-theme-line: light-dark(#e4dbd1, #392e26);
  --vq-theme-line-strong: light-dark(#837264, #8d7c6e);
  --vq-theme-accent: light-dark(#a2400f, #f2a27a);
  --vq-theme-accent-soft: light-dark(#fbeadf, #3b2216);
  --vq-theme-primary: light-dark(#b3440f, #ee8a57);
  --vq-theme-on-primary: light-dark(#ffffff, #1c0d05);
  --vq-theme-focus: light-dark(#a2400f, #f2a27a);
  --vq-theme-radius: 0.125rem;
  --vq-theme-display: 'Avenir Next', 'Segoe UI Variable Display', ui-sans-serif, system-ui, sans-serif;
}
```

Anything you leave out keeps its default. This theme leaves the danger, success and warning colours alone, because the defaults
already read on its surfaces.

## 2 · Apply it and choose the mode

```html
<div id="app" class="vq-design" data-brand="ember">
  <vertique-console></vertique-console>
</div>
```

```css
:root { color-scheme: light dark; }            /* follow the operating system */
:root[data-theme='light'] { color-scheme: light; }
:root[data-theme='dark'] { color-scheme: dark; }
```

- Remove `data-brand` and the default returns. Switch it from your own settings control.
- Mode comes from `color-scheme`, set by your page. To fix one region to a mode, set `color-scheme` on that region.
- `class="vq-design"` plus `data-theme="light"` or `"dark"` does the same for a container and exposes the resolved tokens to your
  own content, once you load `@vertique/ui-design/theme.css`. The elements themselves also accept `data-theme` on their host.
- **Do not set `color-scheme` inside a theme.** It would pin the theme to one mode and break the system setting.

## 3 · Serve the fonts

The theme names font families; your page serves them. Declare `@font-face` in a stylesheet your page loads, **never inside a
component**: browsers ignore `@font-face` in a shadow root.

| Token | Default family | Used for |
| --- | --- | --- |
| `font` | `Inter Variable`, then `Inter` | Text and controls |
| `display` | `Schibsted Grotesk Variable`, then `Schibsted Grotesk` | Headings, figures and the wordmark |
| `mono` | `JetBrains Mono Variable`, then `JetBrains Mono` | Identifiers, badges and keys |

Every stack ends in a system family, so a page that serves no font still renders legibly. Self-host the files and allow them with
`font-src 'self'`. The packages never load a font from the network. To use your own typeface, set `--vq-theme-font`,
`--vq-theme-display` or `--vq-theme-mono`.

## Token reference

| Token | Meaning | Contrast it must keep |
| --- | --- | --- |
| `bg`, `panel`, `soft` | Page, raised surface, hover and quiet fill | The surfaces for everything below |
| `ink`, `muted` | Body text, secondary text | 4.5:1 on `bg`, `panel`, `soft` and `accent-soft` |
| `line` | Decorative hairline | None: never the only mark of a boundary |
| `line-strong` | Control and card boundaries | 3:1 on `bg`, `panel`, `soft` and `accent-soft` |
| `accent`, `accent-soft` | Accent text and markers; selected fill | `accent` 4.5:1 on the surfaces and on `accent-soft` |
| `primary`, `on-primary` | Filled button, link and brand mark; the label on it | `primary` 4.5:1 on `bg`, `panel`, `soft`; `on-primary` 4.5:1 on `primary` |
| `danger`, `danger-soft`, `on-danger` | Errors and destructive actions | 4.5:1 for `danger` on the surfaces and `danger-soft`; `on-danger` on `danger` |
| `success`, `success-soft` | Completed state | 4.5:1 on `panel` and `success-soft` |
| `warning`, `warning-soft` | Needs attention | 4.5:1 on `panel` and `warning-soft` |
| `focus` | Focus ring | 3:1 on `bg`, `panel`, `soft` and `accent-soft` |
| `radius` | Corner radius of controls; panels and dialogs add to it | Not applicable |
| `font`, `display`, `mono` | Font stacks | Not applicable |

Check **both** modes. A palette that passes in light and fails in dark is the usual mistake. A status colour is never the only cue:
the elements pair it with text or an icon, and your overrides should keep that. The `contrast` function exported by
`@vertique/ui-design` computes a WCAG ratio for two `#rrggbb` colours.

## The console

The console reads the same tokens, and its brand mark is drawn from `primary`. Its navigation rail is the `panel` surface in
`ink`. For a rail in its own colours set both hooks together, and keep 4.5:1 between them in both modes:

```css
vertique-console {
  --vq-console-rail-bg: #0d2b47;
  --vq-console-rail-ink: #ffffff;
}
```

## Check your theme

1. Compute the pairs in the table for light and for dark, as the example's test does.
2. Open every view, a confirmation dialog and the search palette in both modes. They all take their colours from the tokens.
3. Tab through a screen. The focus ring must show on every surface, including inside a selected row.
4. Turn on forced colours and reduced motion. A theme affects neither.

A failing override looks like this: light text on a light surface is rejected before it ships.

```css
/* Fails: #9aa3aa on #ffffff is 2.6:1, below the 4.5:1 that text needs */
[data-brand='pale'] { --vq-theme-muted: light-dark(#9aa3aa, #bcc1c6); }
```

## Build tools

Write `light-dark()` in your CSS and let it reach the browser unchanged. A build step that lowers it for older browsers (Vite's
default CSS target does) replaces each pair with the value for the mode the page's `color-scheme` selects. The theme then follows
the page, but no longer a region that sets its own `color-scheme` or `data-theme`. Target browsers that support the function
(Chrome 123, Firefox 120, Safari 17.5): the example's [`vite.config.ts`](../../examples/standalone/vite.config.ts) sets
`build.cssTarget` for this.

## Common mistakes

- **Setting `--vq-ink` instead of `--vq-theme-ink`.** The element declares `--vq-ink` itself, so a value set on an ancestor is
  ignored. Set the `--vq-theme-*` name.
- **Writing a single colour.** `--vq-theme-primary: #2470b4` works but is the same colour in dark mode. Write a `light-dark()` pair.
- **Declaring `@font-face` in a component.** It has no effect in a shadow root. Declare it in the page.
- **Styling the dialog separately.** Set tokens on its scope and it follows.


## Supply an application wordmark

The console accepts `brand` for the text and `brand-icon` for the mark that remains visible when the rail collapses. Both are ordinary light DOM slots. Use an externally styled image or a component you own, with an accessible name when the mark communicates information.

```html
<vertique-console>
  <img slot="brand-icon" src="./shop.svg" width="28" height="28" alt="">
  <span slot="brand">Returns desk</span>
</vertique-console>
```
