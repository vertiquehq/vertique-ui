# UI Design Module

> **Status:** Alpha
> **Package:** `@vertique/ui-design` (and `@vertique/ui-design/theme.css`)
> **Artifact:** `dev.vertique:vertique-ui-design`
> **Depends on:** `@vertique/ui-core`, `lit`

The design tokens, the default theme stylesheet and the icon set the other packages draw with.

---

## When To Use It

Load `theme.css` once on any page that shows a Vertique element. Import the TypeScript entry when you need the token values, the
contrast function or an icon in your own element.

---

## Core Concepts

### Theme

`theme.css` defines the `--vq-*` custom properties on `:root` and on any `.vq-design` container. Each colour is a `light-dark()`
pair; the mode follows the CSS `color-scheme` of the page or container. Override a token under your own selector (for example
`[data-brand='ember']`) to re-brand a region without touching an element. Build output must keep `light-dark()`: set the Vite
`build.cssTarget` to `['chrome123', 'firefox120', 'safari17.5']`.

### Tokens and contrast

`colorTokens` lists every colour token as a `[light, dark]` pair. `contrast(a, b)` returns the WCAG ratio of two colours, so a theme's tests can
assert every text pair.

### Icons

`icon(name)` returns a Lit template for a named Lucide icon; `iconNames` lists the supported names. Icons are decorative unless the
host adds a text label.

---

## Key Classes

| Name | Role |
| --- | --- |
| `colorTokens`, `contrast` | Token values and the WCAG contrast ratio |
| `icon`, `iconNames` | The icon set |
| `theme.css` | Default tokens, typography, spacing, focus ring, motion |

---

## Extension Points

- **Scoped themes** by redefining `--vq-theme-*` tokens under a selector; see the theming guide in the repository documentation.
- **Fonts.** The theme names a system font stack; self-host any other font and set the font token.

---

## Dependencies

`@vertique/ui-core`, `lit`. The build bundles icons from `lucide`.

---

## Common Mistakes

- **Overriding one half of a `light-dark()` pair.** Override both values, or the other mode keeps the old colour.
- **Lowering CSS in the build.** A target older than the listed browsers rewrites `light-dark()` and breaks dark mode.
