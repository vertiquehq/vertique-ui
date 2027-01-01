import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect, userEvent } from 'storybook/test'
import { createFilterController } from '@vertique/ui-forms'
import { settle } from '../src/mount.js'
import { staged } from '../src/stage.js'

const meta = { title: 'Forms/Hand-built filters' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>
let nextId = 0

export const Status: Story = {
  render: staged({
    build(world, stage) {
      const form = document.createElement('form')
      const summary = document.createElement('div')
      summary.tabIndex = -1
      summary.setAttribute('role', 'alert')
      const label = document.createElement('label')
      label.textContent = 'Status'
      const input = document.createElement('input')
      const hint = document.createElement('p')
      hint.textContent = 'Enter open or closed.'
      const error = document.createElement('p')
      const apply = document.createElement('button')
      apply.textContent = 'Apply'
      form.append(summary, label, input, hint, error, apply)

      const id = 'status-' + ++nextId
      const controller = createFilterController({
        context: world.session(),
        schema: {
          type: 'object', required: ['state'],
          properties: { state: { type: 'string', enum: ['open', 'closed'] } }
        },
        controls: [{ id, label: 'Status', pointers: ['/state'], parameters: ['state', 'states'], focus: () => input.focus() }]
      })
      const { ids } = controller.bindings(id)
      label.htmlFor = input.id = ids.input
      hint.id = ids.description
      error.id = ids.error
      input.setAttribute('aria-describedby', hint.id + ' ' + error.id)
      let previousSummary = ''
      function render() {
        const binding = controller.bindings(id)
        input.setAttribute('aria-invalid', String(binding.invalid))
        error.textContent = binding.messages.join(' ')
        const entries = controller.summary()
        const signature = JSON.stringify(entries)
        if (signature === previousSummary) return
        previousSummary = signature
        summary.replaceChildren()
        for (const entry of entries) {
          if (!entry.controlId) {
            summary.append(document.createTextNode(entry.message))
            continue
          }
          const link = document.createElement('a')
          link.href = '#' + input.id
          link.textContent = entry.message
          link.onclick = event => { event.preventDefault(); input.focus() }
          summary.append(link)
        }
      }
      const values = () => input.value ? { state: input.value } : {}
      input.oninput = () => { controller.clear(); render() }
      input.onblur = () => { controller.validate(values(), id); render() }
      form.onsubmit = event => {
        event.preventDefault()
        const valid = controller.validate(values())
        render()
        if (!valid) {
          if (controller.bindings(id).invalid) controller.focusFirstInvalid()
          else summary.focus()
        }
      }
      stage.onCleanup(world.locale.subscribe(render))
      render()
      return {
        stage: form,
        controls: [{
          kind: 'button', label: 'Reject the states parameter',
          run() {
            controller.applyIssues({ status: 400, errors: [{ parameter: 'states', location: 'query', type: 'enum' }] })
            render()
          }
        }]
      }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    const input = canvasElement.querySelector('form input')!
    await userEvent.click(canvasElement.querySelector('form button')!)
    await expect(input).toHaveFocus()
    await expect(input).toHaveAttribute('aria-invalid', 'true')
    await userEvent.type(input, 'open')
    await expect(input).toHaveAttribute('aria-invalid', 'false')
  }
}
