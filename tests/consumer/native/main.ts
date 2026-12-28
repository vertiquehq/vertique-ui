import { createEnglishLocale, type LocaleContext, createUiContext, defineMessages, type UiContext } from '@vertique/ui-core'
import { confirmAction, withUiContext, sharedStyles, icon } from '@vertique/ui-components'
import { iconNames } from '@vertique/ui-design'

const messages = defineMessages({
  title: { id: 'items.title', defaultMessage: 'Items', description: 'Label of the inventory badge' }
})

class InventoryCount extends withUiContext(HTMLElement) {
  readonly #root = this.attachShadow({ mode: 'open' })

  constructor() {
    super()
    this.#root.adoptedStyleSheets = sharedStyles()
  }

  protected override onContextChanged() { this.draw() }
  protected override onLocaleChanged() { this.draw() }

  private draw() {
    const status = document.createElement('span')
    status.className = 'badge'
    status.textContent = this.can('items.read') ? this.formatMessage(messages.title) : 'Unavailable'
    const mark = icon('arrow-right')
    if (mark && iconNames.includes('arrow-right')) status.prepend(mark)
    this.#root.replaceChildren(status)
  }

  watch() {
    const ticket = this.ticket('load', 'items')
    ticket.signal.addEventListener('abort', () => { this.dataset.cancelled = 'yes' })
  }
}

function session(capabilities: string[]): UiContext {
  // The host can switch direction and language without installing the optional ICU adapter.
  const listeners = new Set<() => void>()
  let language = 'en'
  const locale: LocaleContext = {
    ...createEnglishLocale(),
    get language() { return language },
    get direction() { return language === 'ar' ? 'rtl' as const : 'ltr' as const },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async update(settings) {
      language = settings.languages?.[0] ?? 'en'
      listeners.forEach(notify => notify())
    },
  }
  return createUiContext({ capabilities, locale, request: async () => { throw Error('Unexpected request') } })
}

const first = session(['items.read'])
const view = document.querySelector<InventoryCount>('inventory-count')!
// Exercise an application that sets the property before the browser upgrades the element.
view.context = first
customElements.define('inventory-count', InventoryCount)
view.watch()
document.querySelector('#locale')!.addEventListener('click', () => {
  void first.locale.update({ languages: ['ar'] })
})
document.querySelector('#detach')!.addEventListener('click', () => {
  view.remove()
  document.body.prepend(view)
})
document.querySelector('#replace')!.addEventListener('click', () => {
  view.context = session([])
})
document.querySelector('#end')!.addEventListener('click', () => view.context?.dispose())

const ask = document.querySelector<HTMLButtonElement>('#ask')!
ask.addEventListener('click', async () => {
  const result = await confirmAction(view, {
    title: 'Remove item?', description: 'This will remove the item.', cancel: 'Keep', confirm: 'Remove', danger: true,
  })
  ask.dataset.answer = String(result)
})
