import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect } from 'storybook/test'
import { registerConsole } from '@vertique/ui-console'
import { defineElement, defineMessages, defineView } from '@vertique/ui-core'
import type { UiContext, ViewDescriptor } from '@vertique/ui-core'
import { sharedStyles, withUiContext } from '@vertique/ui-components'
import { returnsView } from '../../examples/standalone/src/returns.js'
import { staged } from '../src/stage.js'
import { mount, settle, deepAll } from '../src/mount.js'

const meta = {
  title: 'Authoring/Your own view',
  parameters: {
    docs: {
      description: {
        component: 'What an outside team needs: `@vertique/ui-core` for `defineView`, `@vertique/ui-components` for `withUiContext`, and its own data client. The two stories show the smallest view, written in plain DOM, then the Returns view from the example application (a table, a confirmation and a permission-aware action) mounted beside it. Neither imports an internal module, and the console changes for neither.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const helloMessages = defineMessages({
  title: { id: 'hello.title', defaultMessage: 'Hello, shop', description: 'Heading of the example view' },
  body: { id: 'hello.body', defaultMessage: 'This view needs no action. It was registered beside the others.', description: 'Explanation under the heading of the example view' },
  can: { id: 'hello.can', defaultMessage: 'Can approve returns: {answer}', description: 'Shows whether the user may approve returns. {answer} is "yes" or "no".' }
})

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  if (className !== undefined) element.className = className
  if (text !== undefined) element.textContent = text
  return element
}

/**
 * The smallest useful element, in plain DOM. `withUiContext` owns the context lifecycle, so the view does not: it
 * subscribes on connect, releases on removal or replacement, and calls the redraw below when the context or the language changes.
 */
class HelloShop extends withUiContext(HTMLElement) {
  readonly #shadow = this.attachShadow({ mode: 'open' })

  constructor() {
    super()
    this.#shadow.adoptedStyleSheets = sharedStyles()
  }

  /** Runs when the element connects, even before a context arrives, so the first drawing never waits for one. */
  protected override onContextChanged(): void {
    this.draw()
  }

  protected override onLocaleChanged(): void { this.draw() }

  draw(): void {
    const view = node('section', 'view')
    const head = node('header', 'view-head')
    const title = node('div')
    title.append(node('h2', undefined, this.formatMessage(helloMessages.title)))
    head.append(title)
    view.append(
      head,
      node('p', undefined, this.formatMessage(helloMessages.body)),
      node('p', 'muted', this.formatMessage(helloMessages.can, { answer: this.can('shop.returns.approve') ? 'yes' : 'no' }))
    )
    this.#shadow.replaceChildren(view)
  }
}

const helloView: ViewDescriptor = defineView({
  id: 'hello',
  label: 'Hello',
  requires: [],
  icon: 'info',
  group: 'Shop',
  async mount(container: HTMLElement, context: UiContext, signal: AbortSignal) {
    defineElement('shop-hello', HelloShop)
    if (signal.aborted) return () => {}
    const element = document.createElement('shop-hello') as HelloShop
    element.context = context
    container.replaceChildren(element)
    return () => element.remove()
  }
})

/** Register two third-party views beside each other in the console. Neither knows the other exists. */
export const TwoViewsInOneConsole: Story = {
  render: staged({
    events: ['vertique-view-selected', 'shop-return-selected'],
    build(world) {
      registerConsole()
      const element = mount('vertique-console', { context: world.session('manager'), views: [helloView, returnsView], workspace: 'Shop', activeView: 'hello' })
      return { stage: element, note: 'Open Returns from the navigation, then Hello again: each mount is disposed once.' }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement, 400)
    const hello = deepAll(canvasElement, 'shop-hello')
    await expect(hello.length).toBe(1)
    await expect(hello[0]?.shadowRoot?.querySelector('h2')?.textContent).toBe('Hello, shop')
  }
}
