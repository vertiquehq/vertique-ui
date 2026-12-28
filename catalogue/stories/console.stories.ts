import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect } from 'storybook/test'
import { registerConsole } from '@vertique/ui-console'
import type { ConsoleElement } from '@vertique/ui-console'
import { returnsView } from '../../examples/standalone/src/returns.js'
import { openReturnView } from '../../examples/standalone/src/open-return.js'
import { SHOP } from '../../examples/standalone/src/shop.js'
import { staged } from '../src/stage.js'
import type { Persona, World } from '../src/stage.js'
import { mount, settle, deepAll } from '../src/mount.js'

const meta = {
  title: 'Console/vertique-console',
  parameters: {
    docs: {
      description: {
        component: '`<vertique-console>` lists the views a person may use, mounts one at a time, keeps the address in step through the host and tears each view down cleanly. It owns no data: each view reads through the context you give it. A view is a plain `defineView` value, so the console, the Returns list and the “Open a return” form below are three independent pieces.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const EVENTS = ['vertique-view-selected', 'shop-return-selected', 'vertique-overview-refresh'] as const

function shell(world: World, persona: Persona, props: Partial<ConsoleElement> = {}): ConsoleElement {
  registerConsole()
  const element = mount('vertique-console', {
    context: world.session(persona),
    views: [returnsView, openReturnView],
    workspace: 'Shop',
    userName: 'Sam Rivera',
    overview: [{ id: 'returns', label: 'Returns', view: 'returns', requires: [SHOP.read], status: 'ready', basis: 'loaded', count: 3, more: true }],
    ...props
  })
  // The host router: a selection inside Returns becomes the route's parameters.
  element.addEventListener('shop-return-selected', event => {
    const { returnId } = (event as CustomEvent<{ returnId: string | null }>).detail
    element.activeView = 'returns'
    element.params = returnId === null ? {} : { id: returnId }
  })
  return element
}

const nav = (root: ParentNode): string[] => deepAll(root, 'nav a, nav button').map(item => item.textContent?.trim() ?? '')

/** A manager: Overview, Returns and Open a return are listed and searchable. */
export const Manager: Story = {
  render: staged({
    events: EVENTS,
    latencyMs: 120,
    build: world => ({ stage: shell(world, 'manager', { activeView: 'returns' }), note: 'Try Ctrl+K (or ⌘K) to search, then select a row in Returns.' })
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement, 600)
    await expect(nav(canvasElement).join(' ')).toContain('Open a return')
  }
}

/** A clerk can open returns but approval is hidden inside the view; both views are still listed. */
export const Clerk: Story = {
  render: staged({ events: EVENTS, build: world => ({ stage: shell(world, 'clerk', { activeView: 'returns' }) }) })
}

/** No shop action: no view is listed, a deep link to one looks the same as a missing one and the shop is never asked. */
export const NoAccess: Story = {
  render: staged({
    events: EVENTS,
    build: world => ({ stage: shell(world, 'none', { activeView: 'returns' }), note: 'The request log stays empty.' })
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement, 400)
    await expect(nav(canvasElement).join(' ')).not.toContain('Returns')
    await expect(canvasElement.querySelectorAll('.vqs-requests li code').length).toBe(0)
  }
}

/** A deep link: the route parameter selects a row, and the host router keeps it in step with later selections. */
export const DeepLink: Story = {
  render: staged({
    events: EVENTS,
    build: world => ({ stage: shell(world, 'manager', { activeView: 'returns', params: { id: 'r-1002' } }) })
  })
}

/** Add and remove a module with no change to unrelated views: only the list and the mounts move. */
export const AddAndRemoveAModule: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = shell(world, 'manager', { views: [returnsView] })
      let withForm = false
      return {
        stage: element,
        controls: [{
          kind: 'button',
          label: 'Add or remove “Open a return”',
          run: () => { withForm = !withForm; element.views = withForm ? [returnsView, openReturnView] : [returnsView] }
        }],
        note: 'Removing a module disposes its mount and removes its navigation entry and search results. Returns is untouched.'
      }
    }
  })
}

/** Changing the person replaces the context: every mounted view is released, then mounted again with the new capabilities. */
export const SwitchPerson: Story = {
  render: staged({
    events: EVENTS,
    build(world, stage) {
      const element = shell(world, 'manager', { activeView: 'returns' })
      let current: Persona = 'manager'
      return {
        stage: element,
        controls: [{
          kind: 'choice',
          label: 'Person',
          options: [{ value: 'manager', label: 'Manager' }, { value: 'clerk', label: 'Clerk' }, { value: 'none', label: 'No access' }],
          value: () => current,
          set: value => {
            const previous = element.context
            current = value as Persona
            element.context = world.session(current)
            previous?.dispose()
            stage.refresh()
          }
        }]
      }
    }
  })
}
