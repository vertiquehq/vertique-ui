// A field widget: an application control for one kind of field, plugged into <vertique-form> by name.
//
// The form owns the label, the description, the problems and the validation. The widget owns only the
// control, and reports values with `emit`. A hint (`{ widget: 'quantity' }`) asks for it; a field the
// widget cannot handle, or a widget that throws, falls back to the built-in control.

import { createFieldRegistry } from '@vertique/ui-forms'
import type { FieldRegistry, FieldState, FieldWidget, FieldWidgetHandle } from '@vertique/ui-forms'

function step(state: FieldState, by: number): number {
  const current = typeof state.value === 'number' ? state.value : 0
  const minimum = typeof state.hint['min'] === 'number' ? state.hint['min'] : Number.MIN_SAFE_INTEGER
  const maximum = typeof state.hint['max'] === 'number' ? state.hint['max'] : Number.MAX_SAFE_INTEGER
  return Math.min(maximum, Math.max(minimum, current + by))
}

export const quantityWidget: FieldWidget = {
  types: ['integer'],
  mount(container, initial, emit): FieldWidgetHandle {
    let state = initial
    const row = document.createElement('div')
    row.className = 'cluster'

    const input = document.createElement('input')
    input.type = 'text'
    input.inputMode = 'numeric'
    input.autocomplete = 'off'

    const button = (label: string, by: number): HTMLButtonElement => {
      const element = document.createElement('button')
      element.type = 'button'
      element.textContent = by < 0 ? '−' : '+'
      element.setAttribute('aria-label', label)
      element.addEventListener('click', () => emit(step(state, by)))
      return element
    }
    const fewer = button('Fewer', -1)
    const more = button('More', 1)

    input.addEventListener('input', () => {
      const text = input.value.trim()
      if (text === '') emit(undefined)
      else if (/^-?\d{1,15}$/.test(text)) emit(Number(text))
      else emit(undefined, true)          // text that is not a value: the form blocks submission until it is
    })

    row.append(fewer, input, more)
    container.replaceChildren(row)

    const draw = (next: FieldState): void => {
      state = next
      input.id = next.ids.input
      input.disabled = next.disabled
      fewer.disabled = more.disabled = next.disabled
      input.setAttribute('aria-invalid', next.invalid ? 'true' : 'false')
      input.setAttribute('aria-describedby', `${next.ids.description} ${next.ids.error}`)
      // Do not overwrite what the person is typing with an older canonical value.
      const root = input.getRootNode()
      const focused = root instanceof ShadowRoot ? root.activeElement === input : document.activeElement === input
      if (!focused) input.value = typeof next.value === 'number' ? next.locale.number(next.value) : ''
    }
    draw(initial)
    return { update: draw, dispose: () => container.replaceChildren(), focus: () => input.focus() }
  }
}

/** The registry a host passes to the form as `fields`. */
export function createFieldWidgets(): FieldRegistry {
  const registry = createFieldRegistry()
  registry.register('quantity', quantityWidget)
  return registry
}
