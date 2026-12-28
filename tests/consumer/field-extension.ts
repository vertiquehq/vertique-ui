// A custom field widget written with native DOM only: typed state in, one canonical value out,
// explicit disposal, registered by name and attached to a form through the public forms API.
// It compiles on its own and makes no network call.

import { createFieldRegistry } from '@vertique/ui-forms'
import type { FieldState, FieldWidget, FieldWidgetHandle, FormElement } from '@vertique/ui-forms'

/** What the control shows for one state. A pure function of the state, so it is easy to test. */
interface StepperView {
  readonly text: string
  readonly unit: string
  readonly disabled: boolean
  readonly invalid: boolean
  readonly problems: string
}

function viewOf(state: FieldState): StepperView {
  const unit = state.hint['unit']
  return {
    text: typeof state.value === 'number' ? String(state.value) : '',
    unit: typeof unit === 'string' ? unit : '',
    disabled: state.disabled,
    invalid: state.invalid,
    problems: state.messages.join(' ')
  }
}

/** The text the control would hold already stands for this value, so typing is never overwritten. */
function sameValue(typed: string, wanted: string): boolean {
  if (typed === '' || wanted === '') return typed === wanted
  return Number(typed) === Number(wanted)
}

export const unitStepper: FieldWidget = {
  types: ['number', 'integer'],
  mount(container, initial, emit): FieldWidgetHandle {
    const doc = container.ownerDocument
    const stop = new AbortController()
    let state = initial

    const input = doc.createElement('input')
    input.type = 'number'
    input.id = initial.ids.input
    const unit = doc.createElement('span')
    const problems = doc.createElement('span')
    problems.id = initial.ids.error
    const shown = doc.createElement('output')
    container.replaceChildren(input, unit, problems, shown)

    input.addEventListener('input', () => {
      if (input.validity.badInput) {
        // Text the widget cannot turn into a number blocks submission until it is fixed.
        emit(undefined, true)
      } else if (input.value === '') {
        emit(undefined)
      } else {
        emit(input.valueAsNumber)
      }
    }, { signal: stop.signal })

    function render(next: FieldState): void {
      state = next
      const view = viewOf(next)
      input.hidden = next.display
      shown.hidden = !next.display
      input.step = next.type === 'integer' ? '1' : 'any'
      input.disabled = view.disabled
      input.setAttribute('aria-invalid', String(view.invalid))
      input.setAttribute('aria-describedby', next.ids.error)
      if (!input.validity.badInput && !sameValue(input.value, view.text)) input.value = view.text
      unit.textContent = view.unit
      problems.textContent = view.problems
      shown.textContent = typeof next.value === 'number' ? next.locale.number(next.value) + ' ' + view.unit : ''
    }
    render(state)

    return {
      update: render,
      focus() {
        if (!state.display) input.focus()
      },
      dispose() {
        stop.abort()
        container.replaceChildren()
      }
    }
  }
}

/** Registers the widget under the name hints use, hands the registry to the form and returns the undo. */
export function attachFieldExtension(form: FormElement): () => void {
  const registry = createFieldRegistry()
  const unregister = registry.register('unit-stepper', unitStepper)
  form.fields = registry
  form.hints = { '/limit': { widget: 'unit-stepper', unit: 'ms' } }
  return () => {
    unregister()
    delete form.fields
  }
}
