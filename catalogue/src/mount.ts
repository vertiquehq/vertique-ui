// Create a packaged element and hand it its inputs the way a host does: as DOM properties, after the
// element is defined. Nothing registers here; every story calls the package's own register function.

export type Props<E extends HTMLElement> = { [K in keyof E]?: E[K] }

export function mount<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  Object.assign(element, props)
  return element
}

/** A labelled block, for a stage that shows several elements side by side. */
export function labelled(label: string, ...children: Node[]): HTMLElement {
  const group = document.createElement('div')
  group.setAttribute('role', 'group')
  group.setAttribute('aria-label', label)
  const heading = document.createElement('p')
  heading.className = 'vqs-muted'
  heading.textContent = label
  group.append(heading, ...children)
  return group
}

/** Resolves after the stage's elements have loaded and rendered. Stories use it in play functions. */
export async function settle(root: ParentNode, ms = 400): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms))
  await Promise.all([...root.querySelectorAll<HTMLElement & { updateComplete?: Promise<unknown> }>('*')].map(element => element.updateComplete))
}

/** Every element matching `selector` in the tree, looking through open shadow roots. */
export function deepAll(root: ParentNode, selector: string): Element[] {
  const found: Element[] = [...root.querySelectorAll(selector)]
  for (const host of root.querySelectorAll('*')) {
    if (host.shadowRoot) found.push(...deepAll(host.shadowRoot, selector))
  }
  return found
}
