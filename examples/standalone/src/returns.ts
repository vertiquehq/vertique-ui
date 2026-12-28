// The Returns view: a descriptor the console can list, gate and mount beside any other view.
//
// The descriptor is a plain value. The element behind it loads lazily, so a person who never opens
// Returns never downloads it, and an unmount during the load leaves nothing behind.

import { defineView } from '@vertique/ui-core'
import type { ViewDescriptor } from '@vertique/ui-core'
import type { ConsoleRoute, ConsoleViewContainer } from '@vertique/ui-console'
import { SHOP } from './shop.js'

export const RETURNS_VIEW = 'returns'

export const returnsView: ViewDescriptor = defineView({
  id: RETURNS_VIEW,
  label: 'Returns',
  requires: [SHOP.read],
  icon: 'package',
  group: 'Shop',
  async mount(container, context, signal) {
    const { registerReturns } = await import('./returns-element.js')
    // The console unmounted (or the context ended) while the module loaded: mount nothing.
    if (signal.aborted) return () => {}
    registerReturns()
    const element = document.createElement('shop-returns')
    element.context = context
    // The console hands the route to the container: the first value now, every change as an event.
    element.returnId = (container as ConsoleViewContainer).route?.params['id']
    const onRoute = (event: Event): void => {
      element.returnId = (event as CustomEvent<ConsoleRoute>).detail.params['id']
    }
    container.addEventListener('vertique-route-change', onRoute)
    container.replaceChildren(element)
    return () => {
      container.removeEventListener('vertique-route-change', onRoute)
      element.remove()
    }
  }
})
