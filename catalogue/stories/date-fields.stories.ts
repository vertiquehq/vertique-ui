import type { Meta, StoryObj } from '@storybook/web-components-vite'
import { registerDateField, registerDateTimeField, type DateFieldElement } from '@vertique/ui-time'
import { staged } from '../src/stage.js'

const meta = { title: 'Time/Date fields' } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

function example(props: Partial<DateFieldElement>, timed = false): Story {
  return {
    render: staged({
      build(world) {
        if (timed) registerDateTimeField()
        else registerDateField()
        const field = document.createElement(timed ? 'vertique-date-time-field' : 'vertique-date-field')
        Object.assign(field, {
          context: world.session(), name: 'appointment', label: timed ? 'Appointment time' : 'Appointment date',
          defaultValue: props.value ?? '', ...props
        })
        const form = document.createElement('form')
        const submit = document.createElement('button')
        submit.textContent = 'Check form data'
        const reset = document.createElement('button')
        reset.type = 'reset'
        reset.textContent = 'Reset'
        const result = document.createElement('output')
        form.onsubmit = event => {
          event.preventDefault()
          result.textContent = JSON.stringify(Object.fromEntries(new FormData(form)))
        }
        form.onreset = form.oninput = () => { result.textContent = '' }
        form.append(field, submit, reset, result)
        return { stage: form }
      }
    })
  }
}

export const Empty = example({})
export const Required = example({ required: true })
export const Valid = example({ value: '2027-01-02' })
export const Partial = example({ value: '2027-01-' })
export const Invalid = example({ value: '2027-02-30' })
export const Disabled = example({ disabled: true, value: '2027-01-02' })
export const ServerError = example({ error: 'Choose a business day.', value: '2027-01-02' })
export const ExactTime = example({ value: '2027-01-01T10:30:00.123456Z' }, true)
export const TimeRequired = example({ required: true }, true)
export const TimeInvalid = example({ value: '2027-01-02T12:' }, true)
export const TimeDisabled = example({ disabled: true }, true)
export const TimeServerError = example({ error: 'Choose an earlier time.' }, true)
