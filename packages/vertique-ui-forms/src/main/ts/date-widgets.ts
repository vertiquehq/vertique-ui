import { registerCalendar, type CalendarElement } from '@vertique/ui-time'
import { timeFor } from '@vertique/ui-time/range'
import type { FieldState, FieldWidget } from './form-types.js'
import { formsMessages as messages } from './messages.js'
import { isDate } from './schema-validate.js'

/** Keep the input in the generated label's tree. Each mount owns its uncommitted text. */
function editor(timed: boolean): FieldWidget {
  return {
    types: ['string'],
    mount(container, initial, emit) {
      const doc = container.ownerDocument
      const input = doc.createElement('input')
      const choose = doc.createElement('button')
      const hint = doc.createElement('div')
      const status = doc.createElement('div')
      status.setAttribute('role', 'status')
      choose.type = 'button'
      input.autocomplete = 'off'
      container.replaceChildren(input, choose, hint, status)
      let state = initial
      let calendar: CalendarElement | undefined
      let generation = 0
      let disposed = false
      let partial = false
      let zone = initial.locale.timeZone
      let previous: unknown
      const time = timeFor(initial.locale)
      const wall = (value: string) => time.wallTime(value, state.locale.timeZone)
      // Preserve schema-valid precision and leap seconds outside the civil editor's grammar.
      const raw = !time.civilAvailable || !!(timed && initial.value && !wall(String(initial.value)))

      function close(focus = false) {
        generation++
        calendar?.remove()
        calendar = undefined
        choose.setAttribute('aria-expanded', 'false')
        status.textContent = ''
        if (focus) choose.focus()
      }

      function edit() {
        if (disposed || state.disabled || state.display) return
        const value = input.value
        let result: string | undefined = value
        if (!raw) {
          if (timed) result = time.toInstant(value, zone)
          else if (!isDate(value) || value.startsWith('0000')) result = undefined
        }
        partial = !!value && !result
        status.textContent = ''
        previous = result || undefined
        if (partial) emit(undefined, true)
        else emit(previous)
      }

      function commit() {
        if (raw || !timed || partial || !previous || state.display || state.disabled) return
        const adjusted = wall(String(previous))
        if (adjusted && adjusted.slice(0, 16) !== input.value.slice(0, 16)) {
          input.value = adjusted
          status.textContent = state.locale.formatMessage(messages.adjustedTime, { value: adjusted })
        }
      }

      input.oninput = edit
      input.onchange = commit
      choose.onclick = async () => {
        if (state.disabled || state.display || disposed) return
        if (calendar) return close(true)
        const token = ++generation
        status.textContent = state.locale.formatMessage(messages.calendarLoading)
        try {
          await registerCalendar()
          if (token !== generation || disposed || state.disabled || state.display) return
          calendar = doc.createElement('vertique-calendar')
          calendar.context = { locale: state.locale }
          const day = input.value.slice(0, 10)
          if (isDate(day)) calendar.value = day
          calendar.addEventListener('vertique-date-change', event => {
            event.stopPropagation()
            const clock = input.value.split('T')[1] || '00:00'
            input.value = event.detail.value + (timed ? 'T' + clock : '')
            edit()
            close(true)
            commit()
          })
          calendar.onkeydown = event => {
            if (event.key !== 'Escape') return
            event.preventDefault()
            event.stopPropagation()
            close(true)
          }
          status.textContent = ''
          choose.setAttribute('aria-expanded', 'true')
          container.append(calendar)
          queueMicrotask(() => calendar?.focus())
        } catch {
          if (token === generation) status.textContent = state.locale.formatMessage(messages.calendarError)
        }
      }

      function update(next: FieldState) {
        state = next
        const { locale, ids, display, disabled } = state
        const value = typeof state.value === 'string' ? state.value : ''
        const zoneChanged = zone !== locale.timeZone
        zone = locale.timeZone
        if (!partial && (previous !== state.value || zoneChanged)) {
          input.value = timed && !raw && value ? wall(value) ?? value : value
          previous = state.value
        }
        input.id = ids.input
        const kind = !timed && raw && !display ? 'date' : 'text'
        if (input.type !== kind) input.type = kind
        input.readOnly = display
        input.disabled = disabled && !display
        input.setAttribute('aria-invalid', String(state.invalid))
        input.setAttribute('aria-required', String(state.required))
        hint.id = ids.input + '-format'
        input.setAttribute('aria-describedby', [ids.description, hint.id, ids.error].join(' '))
        const help = timed ? raw ? locale.formatMessage(messages.helpDateTime)
          : locale.formatMessage(messages.wallTime, { zone }) : ''
        hint.textContent = [!time.civilAvailable ? locale.formatMessage(messages.calendarUnavailable) : '', help].filter(Boolean).join(' ')
        choose.hidden = raw || display
        choose.disabled = disabled
        choose.textContent = locale.formatMessage(messages.chooseDate, { label: state.label })
        choose.setAttribute('aria-expanded', String(!!calendar))
        if (disabled || display) close()
        else if (calendar && zoneChanged && !partial) calendar.value = input.value.slice(0, 10) || undefined
        if (timed && zoneChanged && !partial && !raw && value && input.value !== value) {
          status.textContent = locale.formatMessage(messages.changedZone, { zone })
        }
      }

      update(initial)
      return {
        update,
        focus: () => input.focus(),
        dispose() {
          disposed = true
          close()
          choose.onclick = input.onchange = input.oninput = null
        }
      }
    }
  }
}

export const dateWidget = editor(false)
export const dateTimeWidget = editor(true)
