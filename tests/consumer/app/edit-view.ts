// A form view: the form checks the draft and returns the exact value; this view owns submission.

import { defineView } from '@vertique/ui-core'
import { segment } from '@vertique/ui-core/transport'
import type { ConsoleViewContainer } from '@vertique/ui-console'

const schema = {
  type: 'object',
  required: ['name', 'amount'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', title: 'Name', minLength: 3, maxLength: 40 },
    status: { type: 'string', title: 'Status', enum: ['open', 'closed'] },
    amount: { type: 'string', title: 'Amount', format: 'decimal' },
    urgent: { type: 'boolean', title: 'Urgent' }
  }
}

interface Item { id: string; name: string; status: string; amount: string }

export const editView = defineView({
  id: 'edit',
  label: 'Edit item',
  requires: ['items.write'],
  icon: 'pencil',
  group: 'Work',
  async mount(container, context, signal) {
    const { registerForm } = await import('@vertique/ui-forms')
    if (signal.aborted) return () => {}
    registerForm()
    const id = (container as ConsoleViewContainer).route?.params['id']
    const wrapper = document.createElement('section')
    const status = document.createElement('p')
    status.setAttribute('role', 'status')
    const form = document.createElement('vertique-form')
    form.context = context
    form.schema = schema
    const submit = document.createElement('button')
    submit.type = 'button'
    submit.textContent = 'Save item'
    wrapper.append(form, submit, status)
    container.replaceChildren(wrapper)

    if (id !== undefined) {
      const loaded = await context.transport.read<Item>({ operation: 'items.read', method: 'GET', path: '/items/' + segment(id), signal })
      if (signal.aborted) return () => {}
      if (loaded.kind === 'ok') form.values = loaded.data
    }
    submit.addEventListener('click', async () => {
      const checked = await form.validate()
      if (!checked.valid) { status.textContent = 'Fix the highlighted fields.'; return }
      const sent = await context.transport.write<Item>({
        operation: 'items.write', method: 'POST', signal,
        path: id === undefined ? '/items' : '/items/' + segment(id), body: JSON.stringify(checked.value)
      }, 'applied')
      if (sent.kind === 'refused' && sent.problem.errors) form.issues = sent.problem.errors
      status.textContent = sent.kind === 'applied' ? 'Saved' : 'Not saved'
    })
    return () => { wrapper.remove() }
  }
})
