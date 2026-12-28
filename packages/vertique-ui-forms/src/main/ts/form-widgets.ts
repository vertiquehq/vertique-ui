// A ready-made field widget: money. A host registers it under any name it chooses and points a hint at
// it. The currency comes from a permitted dependency path or a fixed hint member; with neither, the field
// falls back to a plain number. Nothing here reaches the network or the host document.

import type { FieldState, FieldWidget, FieldWidgetHandle } from './form-types.js'
import { canonicalToText, numberInfo, parseEntry, plainDecimal, toNumber } from './form-number.js'

const CURRENCY = /^[A-Za-z]{3}$/

function currencyOf(state: FieldState): string | undefined {
  const fromPath = state.dependencies.currencyPath
  const candidate = typeof fromPath === 'string' ? fromPath : typeof state.hint.currency === 'string' ? state.hint.currency : undefined
  return candidate !== undefined && CURRENCY.test(candidate) ? candidate.toUpperCase() : undefined
}

function formatter(state: FieldState, currency: string | undefined): Intl.NumberFormat | undefined {
  try {
    return currency
      ? new Intl.NumberFormat(state.locale.language, { style: 'currency', currency })
      : new Intl.NumberFormat(state.locale.language)
  } catch {
    return undefined
  }
}

function displayText(state: FieldState): string {
  const value = state.value
  if (value === undefined || value === null) return ''
  const currency = currencyOf(state)
  const format = formatter(state, currency)
  try {
    if (typeof value === 'number') return format ? format.format(value) : String(value)
    // An exact decimal string keeps its precision through Intl when the engine supports string input.
    if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) return format ? format.format(value as unknown as number) : value
  } catch {
    /* fall through to the plain value */
  }
  return String(value)
}

export interface MoneyWidgetOptions {
  /** Text shown after the amount in input mode when no currency is known. Defaults to nothing. */
  readonly unitLabel?: string
}

export function createMoneyWidget(options: MoneyWidgetOptions = {}): FieldWidget {
  return {
    types: ['number', 'integer', 'string'],
    mount(container, initial, emit): FieldWidgetHandle {
      let state = initial
      const doc = container.ownerDocument
      const wrapper = doc.createElement('span')
      wrapper.className = 'money'
      container.replaceChildren(wrapper)
      let input: HTMLInputElement | undefined
      let suffix: HTMLElement | undefined
      let text: HTMLElement | undefined

      const apply = (): void => {
        if (state.display) {
          text ??= doc.createElement('span')
          text.textContent = displayText(state)
          if (wrapper.firstChild !== text) wrapper.replaceChildren(text)
          return
        }
        if (!input) {
          input = doc.createElement('input')
          input.type = 'text'
          input.inputMode = 'decimal'
          input.autocomplete = 'off'
          suffix = doc.createElement('span')
          suffix.className = 'muted'
          input.addEventListener('input', onInput)
          wrapper.replaceChildren(input, ' ', suffix)
        }
        input.id = state.ids.input
        input.disabled = state.disabled
        input.required = state.required
        input.setAttribute('aria-describedby', `${state.ids.description} ${state.ids.error}`)
        input.setAttribute('aria-invalid', state.invalid ? 'true' : 'false')
        const currency = currencyOf(state)
        if (suffix) suffix.textContent = currency ?? options.unitLabel ?? ''
        const typed = interpret(input.value)
        const unchanged =
          typed.kind === 'empty'
            ? state.value === undefined || state.value === null
            : typed.kind === 'invalid'
              ? state.value === undefined
              : typed.value === state.value
        if (!unchanged) input.value = textFor(state.value)
      }

      const textFor = (value: unknown): string => {
        const info = numberInfo(value => state.locale.number(value))
        if (typeof value === 'number') return canonicalToText(plainDecimal(value), info)
        if (typeof value === 'string') return canonicalToText(value, info)
        return ''
      }

      const interpret = (raw: string): { kind: 'empty' } | { kind: 'invalid' } | { kind: 'value'; value: number | string } => {
        if (raw.trim() === '') return { kind: 'empty' }
        const entry = parseEntry(raw, numberInfo(value => state.locale.number(value)))
        if (!entry.ok) return { kind: 'invalid' }
        if (state.type === 'string') return { kind: 'value', value: entry.canonical }
        const converted = toNumber(entry, state.type === 'integer')
        return converted.ok ? { kind: 'value', value: converted.value } : { kind: 'invalid' }
      }

      const onInput = (): void => {
        if (!input) return
        const typed = interpret(input.value)
        if (typed.kind === 'empty') emit(undefined)
        else if (typed.kind === 'invalid') emit(undefined, true)
        else emit(typed.value)
      }

      apply()
      return {
        update(next) {
          state = next
          apply()
        },
        focus() {
          input?.focus()
        },
        dispose() {
          input?.removeEventListener('input', onInput)
          wrapper.remove()
        }
      }
    }
  }
}
