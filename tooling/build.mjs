import { buildPackages } from '@vertique/ui-build'
import { tokenDeclarations } from '../packages/vertique-ui-design/src/main/ts/visual-tokens.ts'
import { elements } from './elements.mjs'
import { root, packages } from './packages.mjs'

// Opt in on a container. Native controls and application content can use the same tokens
// as shadow roots without installing a reset or affecting the rest of the document.
const themeCss = `:where(.vq-design) {
  color-scheme: light dark;
  ${tokenDeclarations()}
  color: var(--vq-ink);
  background: var(--vq-bg);
  font-family: var(--vq-font);
}
:where(.vq-design[data-theme="light"]) { color-scheme: light; }
:where(.vq-design[data-theme="dark"]) { color-scheme: dark; }
`

await buildPackages({
  root, packages, elements, themeCss,
  version: packages.get('ui-core').pkg.version,
  names: process.argv.slice(2),
})
