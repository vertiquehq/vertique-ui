/** Create a registered element and set its properties before attachment. */
export function mount<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}): HTMLElementTagNameMap[K] {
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
  heading.className = 'vq-story-label'
  heading.textContent = label
  group.append(heading, ...children)
  return group
}

/** Every element matching `selector` in the tree, looking through open shadow roots. */
export function deepAll(root: ParentNode, selector: string): Element[] {
  const found: Element[] = [...root.querySelectorAll(selector)]
  if (root instanceof Element && root.shadowRoot) found.push(...deepAll(root.shadowRoot, selector))
  for (const host of root.querySelectorAll('*')) {
    if (host.shadowRoot) found.push(...deepAll(host.shadowRoot, selector))
  }
  return found
}
