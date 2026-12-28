// A form where the application supplies part of the value: a hidden tenant, an excluded requester, a read-only
// country and a read-only code on every line. The browser specification drives it through `window`.

import type { UiContext } from '@vertique/ui-core'
import { createFieldRegistry, registerForm, type FieldModes, type FormRenderer } from '@vertique/ui-forms'

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['tenant', 'requester', 'country', 'note', 'lines'],
  properties: {
    tenant: { type: 'string', title: 'Tenant', minLength: 1 },
    requester: { type: 'string', title: 'Requester', minLength: 1 },
    country: { type: 'string', title: 'Country', enum: ['FI', 'SE'] },
    region: { type: 'string', title: 'Region' },
    note: { type: 'string', title: 'Note', minLength: 2 },
    history: { type: 'array', title: 'History', items: { type: 'string' } },
    address: { type: 'object', title: 'Address', properties: { city: { type: 'string', title: 'City' }, street: { type: 'string', title: 'Street' } } },
    lines: {
      type: 'array',
      title: 'Lines',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['code', 'qty'],
        properties: { code: { type: 'string', title: 'Code' }, qty: { type: 'integer', title: 'Quantity', minimum: 1 } }
      }
    }
  }
}

export const supplied: FieldModes = {
  '/tenant': 'hidden',
  '/requester': 'excluded',
  '/country': 'readonly',
  '/region': 'readonly',
  '/history': 'readonly',
  '/address/city': 'readonly',
  '/lines/*/code': 'readonly'
}

export function open(context: UiContext) {
  registerForm()
  const fields = createFieldRegistry()
  // A widget that tries to change the value as soon as it is mounted.
  fields.register('pushy', {
    types: ['string'],
    mount(container, state, emit) {
      container.dataset.display = String(state.display)
      container.textContent = String(state.value)
      emit('SE')
      return { update: next => { container.textContent = String(next.value) }, dispose: () => {} }
    }
  })
  const form = document.createElement('vertique-form')
  form.context = context
  form.schema = schema
  form.fields = fields
  form.hints = { '/region': { widget: 'pushy' } }
  form.values = { tenant: 't-1', requester: 'mallory', country: 'FI', region: 'North', history: ['Created'], address: { city: 'Oulu' }, lines: [{ code: 'A-1', qty: 2 }] }
  form.fieldModes = supplied
  document.body.append(form)

  const writes: Record<string, boolean> = {}
  const renderer: FormRenderer = {
    mount(container, rendererContext) {
      writes.root = rendererContext.update('', { tenant: 't-2', country: 'SE', note: 'xx', lines: [] })
      writes.lines = rendererContext.update('/lines', [])
      writes.code = rendererContext.update('/lines/0/code', 'B-2')
      writes.country = rendererContext.update('/country', 'SE')
      writes.note = rendererContext.update('/note', 'from renderer')
      container.textContent = 'Custom body'
      return { render: () => {}, dispose: () => {} }
    }
  }
  Object.assign(window, { suppliedForm: { form, writes, renderer } })
}
