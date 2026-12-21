import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect } from 'storybook/test'
import { registerConsole } from '@vertique/ui-console'
import { defineElement, defineView } from '@vertique/ui-core'
import type { UiContext, ViewDescriptor } from '@vertique/ui-core'
import { UiElement, sharedStyles } from '@vertique/ui-components'
import { html } from 'lit'
import { returnsView } from '../../examples/standalone/src/returns.js'
import { staged } from '../src/stage.js'
import { mount, settle, deepAll } from '../src/mount.js'

const meta = {
  title: 'Authoring/Your own view',
  parameters: {
    docs: {
      description: {
        component: 'What an outside team needs: `@vertique/ui-core` for `defineView`, `@vertique/ui-components` for `UiElement`, and its own data client. The two stories show the smallest view, then the Returns view from the example application (a table, a confirmation and a permission-aware action) mounted beside it. Neither imports an internal module, and the console changes for neither.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

/** The smallest useful element: it extends UiElement, so the context lifecycle is not its problem. */
class HelloShop extends UiElement {
  static override styles = [sharedStyles]
  protected override render(): unknown {
    return html`
      <section class="view">
        <header class="view-head"><div><h2>${this.t('hello.title', 'Hello, shop')}</h2></div></header>
        <p>${this.t('hello.body', 'This view needs no action. It was registered beside the others.')}</p>
        <p class="muted">${this.t('hello.can', 'Can approve returns: {answer}', { answer: this.can('shop.returns.approve') ? 'yes' : 'no' })}</p>
      </section>`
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
    await expect(deepAll(canvasElement, 'shop-hello').length).toBe(1)
  }
}
