import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { expect, userEvent } from 'storybook/test'
import { registerForm } from '@vertique/ui-forms'
import type { FormElement } from '@vertique/ui-forms'
import { RETURN_HINTS, RETURN_SCHEMA } from '../../examples/standalone/src/open-return.js'
import { createFieldWidgets } from '../../examples/standalone/src/quantity-widget.js'
import { staged } from '../src/stage.js'
import type { Control, World } from '../src/stage.js'
import { mount, settle, deepAll } from '../src/mount.js'

const meta = {
  title: 'Forms/vertique-form',
  parameters: {
    docs: {
      description: {
        component: '`<vertique-form>` turns a JSON Schema (plus optional hints and a prefill) into an accessible, validated form and returns the exact value. It never submits: the application sends the value and puts what the server says back with `issues`. Call `registerForm()` once and assign `schema`, `values`, `hints` and `issues` as properties.'
      }
    }
  }
} satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const EVENTS = ['vertique-form-state', 'vertique-form-dirty', 'vertique-form-discarded', 'shop-validated'] as const
const FILLED = { customer: 'Aino Salmi', item: 'Trail jacket, size M', amount: '129.90', currency: 'EUR' }

function form(world: World, props: Partial<FormElement> = {}): FormElement {
  registerForm()
  return mount('vertique-form', { context: world.session('manager'), schema: RETURN_SCHEMA, hints: RETURN_HINTS, expected: true, ...props })
}

/** A control that validates the way a submit handler does and records the answer. */
function validate(element: FormElement): Control {
  return {
    kind: 'button',
    label: 'Validate',
    run: async () => {
      const result = await element.validate()
      element.dispatchEvent(new CustomEvent('shop-validated', {
        detail: result.valid ? { valid: true, value: JSON.stringify(result.value) } : { valid: false },
        bubbles: true,
        composed: true
      }))
    }
  }
}

/** Required fields, limits and a decimal format come from the schema alone. */
export const Empty: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = form(world)
      return { stage: element, controls: [validate(element)], note: 'Press Validate with the form empty: focus moves to the first problem.' }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    const validateButton = Array.from(canvasElement.querySelectorAll('.vqs-panel button')).find(button => button.textContent === 'Validate')
    await userEvent.click(validateButton as HTMLElement)
    await settle(canvasElement, 200)
    await expect(canvasElement.querySelector('.vqs-events')?.textContent).toContain('shop-validated')
  }
}

/** A prefill starts a draft. The form reports `dirty` once the person changes it. */
export const Prefilled: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = form(world, { values: FILLED })
      return { stage: element, controls: [validate(element), { kind: 'button', label: 'Reset the draft', run: () => element.reset() }] }
    }
  })
}

/** What the shop says about a field goes back with `issues`, next to the field it belongs to. */
export const ServerProblems: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = form(world, { values: FILLED })
      return {
        stage: element,
        controls: [
          validate(element),
          {
            kind: 'button',
            label: 'The shop rejects the amount',
            run: async () => {
              await element.validate()
              element.issues = [{ pointer: '/amount', type: 'format', args: { format: 'decimal' } }]
            }
          }
        ],
        note: 'Validate first, then let the shop reject the amount. Editing the field clears its problem.'
      }
    }
  })
}

/** While the application sends the value, the whole form is disabled, never half. */
export const Disabled: Story = {
  render: staged({ build: world => ({ stage: form(world, { disabled: true, values: FILLED }) }) })
}

/** A schema outside the supported subset is explained, not guessed at, and nothing can be submitted. */
export const UnsupportedSchema: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = form(world, { schema: { oneOf: [{ type: 'string' }, { type: 'integer' }] }, hints: undefined })
      return { stage: element, controls: [validate(element)] }
    }
  })
}

/** Hints reorder and group fields and set placeholders. They never change validation. */
export const Hints: Story = {
  render: staged({
    build: world => ({
      stage: form(world, {
        hints: {
          '/currency': { order: 1, group: 'Money' },
          '/amount': { order: 2, group: 'Money', placeholder: '0.00' },
          '/customer': { order: 3 },
          '/item': { order: 4 }
        }
      })
    })
  })
}

/**
 * The application supplies some values itself. The customer is read-only and the currency is hidden; both are in
 * the validated value. A hidden value is still in the page, so the server verifies anything it trusts.
 */
export const SuppliedValues: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = form(world, { values: FILLED, fieldModes: { '/customer': 'readonly', '/currency': 'hidden' } })
      return { stage: element, controls: [validate(element)], note: 'Press Validate: the value includes the read-only customer and the hidden currency.' }
    }
  })
}

/** Follows the language and direction of the toolbar. Switch to Arabic for the mirrored layout and formats. */
export const Localized: Story = {
  render: staged({
    build: world => ({
      stage: form(world, { values: FILLED }),
      note: 'Messages without a translation fall back to English; direction and formats follow the toolbar.'
    })
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    await expect(deepAll(canvasElement, 'input').length).toBeGreaterThan(0)
  }
}

/** A field widget: your own control for one field type, requested by a hint and falling back to the built-in one if it cannot serve the field. */
export const CustomFieldWidget: Story = {
  render: staged({
    events: EVENTS,
    build(world) {
      const element = form(world, {
        schema: { type: 'object', required: ['quantity'], properties: { quantity: { type: 'integer', title: 'Quantity', minimum: 1, maximum: 20, default: 1 } } },
        hints: { '/quantity': { widget: 'quantity', min: 1, max: 20 } },
        fields: createFieldWidgets(),
        values: { quantity: 2 }
      })
      return { stage: element, controls: [validate(element)], note: 'The widget draws the control. The form still owns the label, the limits and the problem text.' }
    }
  }),
  play: async ({ canvasElement }) => {
    await settle(canvasElement)
    const more = deepAll(canvasElement, 'button[aria-label="More"]')[0] as HTMLElement
    await userEvent.click(more)
    await settle(canvasElement, 150)
    const input = deepAll(canvasElement, 'input')[0] as HTMLInputElement
    await expect(input.value).toBe('3')
  }
}

const dates = {
  type: 'object', required: ['due', 'starts'],
  properties: {
    due: { type: 'string', title: 'Due date', format: 'date' },
    starts: { type: 'string', title: 'Start time', format: 'date-time', description: 'When the shift starts.' }
  }
}

function schedule(props: Partial<FormElement> = {}): Story {
  return {
    render: staged({
      build(world) {
        const element = form(world, { schema: dates, ...props })
        return { stage: element, controls: [validate(element), { kind: 'button', label: 'Reset', run: () => element.reset() }] }
      }
    })
  }
}

const shift = { due: '2027-01-02', starts: '2027-01-01T10:30:00.123456Z' }
export const EmptyDates = schedule()
export const DateAndTime = schedule({ values: shift })
export const SuppliedTime = schedule({ values: shift, fieldModes: { '/starts': 'readonly' } })
export const DisabledDates = schedule({ values: shift, disabled: true })
export const InvalidDates = schedule({ values: { ...shift, due: '2027-02-30' } })
export const ExactTimestamp = schedule({ values: { ...shift, starts: '2027-01-01T10:30:00.123456789Z' } })
