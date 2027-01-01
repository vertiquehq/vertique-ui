import { defineElement, type UiContext } from '@vertique/ui-core'
import { createFormElement, type FormRenderer } from '@vertique/ui-forms'

const schema = {
  type: 'object', additionalProperties: false, required: ['name'],
  properties: { name: { type: 'string', title: 'Inventory label', minLength: 2 } },
}

interface LabelInputs {
  item?: { id: string; name: string }
  custom?: FormRenderer
}

const ItemLabel = createFormElement<LabelInputs>({
  properties: ['item', 'custom'],
  bind: host => ({
    input: () => ({
      schema,
      values: { name: host.item?.name },
      identity: host.item?.id,
      renderer: host.custom,
    }),
    rendererFailureDetail: () => ({ item: host.item?.id }),
  }),
  message: descriptor => (descriptor.id === 'forms.error.minLength' ? { ...descriptor, defaultMessage: 'Check the label' } : undefined),
})

export function open(context: UiContext) {
  defineElement('shop-item-label', ItemLabel)
  const form = new ItemLabel()
  form.context = context
  form.item = { id: 'item-1', name: 'Compass' }
  const action = (label: string, run: () => void) => {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = run
    document.body.append(button)
  }
  form.addEventListener('vertique-renderer-failed', event => {
    // The form definition decides the detail, so the event map leaves it `unknown`.
    form.dataset.failed = (event.detail as { item: string }).item
  })
  document.body.append(form)
  action('Refresh item', () => { form.item = { id: 'item-1', name: 'Compass' } })
  action('Switch item', () => { form.item = { id: 'item-2', name: 'Lamp' } })
  action('Check item', () => { void form.validate() })
  action('Replace renderer', () => {
    form.custom = { mount() { throw Error('Unavailable') } }
  })
}
