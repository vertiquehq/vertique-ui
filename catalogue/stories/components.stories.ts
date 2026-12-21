import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect } from 'storybook/test'
import { registerReturns } from '../../examples/standalone/src/returns-element.js'
import { confirmAction } from '@vertique/ui-components'
import { staged } from '../src/stage.js'
import { mount, settle, deepAll } from '../src/mount.js'

const meta = {
  title: 'Components/Returns view',
  parameters: {
    docs: {
      description: {
        component: 'The `<shop-returns>` element from the example application: a view written only against public exports. It extends `withUiContext(LitElement, …)`, reads through `context.transport`, shows a `<vertique-table>` and asks for confirmation with `confirmAction`. The panel records what it asked the shop and which events it raised.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const EVENTS = ['shop-return-selected'] as const

/** A manager: the list, a selection that raises one event, and Approve with a confirmation. */
export const Manager: Story = {
  render: staged({
    events: EVENTS,
    latencyMs: 150,
    build(world) {
      registerReturns()
      const element = mount('shop-returns', { context: world.session('manager') })
      // The host decides what a selection means. Here it simply selects, as a router would.
      element.addEventListener('shop-return-selected', event => { element.returnId = (event as CustomEvent<{ returnId: string | null }>).detail.returnId ?? undefined })
      return { stage: element, controls: [{ kind: 'button', label: 'Reset the shop', run: () => world.server.reset() }] }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    await expect(deepAll(canvasElement, 'tbody tr').length).toBe(3)
  }
}

/** A clerk holds read and create but not approve: the button is absent, and the shop would refuse it anyway. */
export const ClerkCannotApprove: Story = {
  render: staged({
    build(world) {
      registerReturns()
      const element = mount('shop-returns', { context: world.session('clerk'), returnId: 'r-1001' })
      return { stage: element, note: 'Row r-1001 is selected, yet no Approve button appears: the view hides what the context does not grant.' }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    const buttons = deepAll(canvasElement, 'button').map(button => button.textContent?.trim())
    await expect(buttons).not.toContain('Approve return')
    await expect(deepAll(canvasElement, '[aria-label="Return detail"], section.panel').length).toBe(1)
  }
}

/** A signed-in person with no shop action sees a denial, and the shop was never asked. */
export const NoAccess: Story = {
  render: staged({
    build(world) {
      registerReturns()
      return { stage: mount('shop-returns', { context: world.session('none') }), note: 'The request log stays empty: no capability, no request.' }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    await expect(canvasElement.querySelectorAll('.vqs-requests li code').length).toBe(0)
  }
}

/** A failed read keeps the person in control: a message and a retry, never invented rows. */
export const ShopUnavailable: Story = {
  render: staged({
    build(world) {
      registerReturns()
      world.fail(503)
      return {
        stage: mount('shop-returns', { context: world.session('manager') }),
        controls: [{ kind: 'button', label: 'The shop recovers', run: () => world.fail(undefined) }],
        note: 'Press “The shop recovers”, then Try again in the view.'
      }
    }
  })
}

/** A slow shop: the table keeps the view busy and nothing flashes. */
export const Loading: Story = {
  render: staged({
    latencyMs: 4000,
    build(world) {
      registerReturns()
      return { stage: mount('shop-returns', { context: world.session('manager') }) }
    }
  })
}

/** At 320 CSS pixels the view reflows without horizontal scrolling of the page. */
export const Narrow: Story = {
  render: staged({
    build(world) {
      registerReturns()
      const frame = document.createElement('div')
      frame.className = 'vqs-narrow'
      frame.append(mount('shop-returns', { context: world.session('manager') }))
      return { stage: frame, note: 'A 20rem container: the width of a phone held upright.' }
    }
  })
}

/** `confirmAction`: a native modal. Escape and Cancel resolve false; focus returns to the button. */
export const Confirmation: Story = {
  render: staged({
    events: ['shop-confirmed'],
    build() {
      const host = document.createElement('div')
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = 'Archive 12 returns'
      button.addEventListener('click', () => {
        void confirmAction(button, {
          title: 'Archive these returns?',
          description: 'Archived returns leave the list. You can restore them for 30 days.',
          confirm: 'Archive',
          cancel: 'Keep them',
          danger: true
        }).then(confirmed => host.dispatchEvent(new CustomEvent('shop-confirmed', { detail: { confirmed }, bubbles: true })))
      })
      host.append(button)
      return { stage: host, note: 'Danger mode starts focus on Cancel.' }
    }
  })
}
