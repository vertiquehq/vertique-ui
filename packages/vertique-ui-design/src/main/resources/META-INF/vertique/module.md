# UI Design Module

> **Status:** Alpha
> **Package:** `@vertique/ui-design` (and `@vertique/ui-design/theme.css`)
> **Artifact:** `dev.vertique.ui:vertique-ui-design`
> **Depends on:** `@vertique/ui-core`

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

`icon(name)` returns a new `<svg>` element (`SVGSVGElement`) for a named Lucide icon; `iconNames` lists the supported names. Append it
to your own DOM, for example `button.append(icon('check') ?? '')`. Each call builds a fresh element, so never share one between
parents.

- **Unknown names** draw a plain circle, so layout never shifts.
- **No document** (server-side rendering, or a non-browser test) returns `null`. Pass a `Document` as the second argument to build
  in another document.
- **Accessibility.** Icons are decorative (`aria-hidden`, not focusable): pair them with visible text or an accessible name on the host.
- **Right-to-left.** Directional icons carry `data-flip`; the host's styles mirror `.icon[data-flip]` in right-to-left.
- **Safe by construction.** Elements are created with `createElementNS` from the bundled icon data, with allowlisted presentation
  attributes only: no markup strings, inline styles, links or scripts. Importing the module touches no DOM.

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

`@vertique/ui-core`. The build bundles icons from `lucide`; the icon set needs no UI framework.

---

## Common Mistakes

- **Overriding one half of a `light-dark()` pair.** Override both values, or the other mode keeps the old colour.
- **Lowering CSS in the build.** A target older than the listed browsers rewrites `light-dark()` and breaks dark mode.
