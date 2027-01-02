// The error summary of a <vertique-form> and the focus that moves to the first error.

import { html, nothing, type TemplateResult } from 'lit'
import { fieldPointer, findField, type DraftProblem, type DraftRead, type DraftState } from './form-draft.js'
import { describeProblem, type MessageProblem } from './form-messages.js'
import { modeAt } from './form-modes.js'
import { fieldLabel, type FormEnv } from './form-model.js'
import type { WidgetHost } from './form-widget-host.js'
import { formsMessages } from './messages.js'

/** What the summary reads from the form. */
export interface SummaryView {
  readonly env: FormEnv
  readonly prefix: string
  readonly draft: DraftState | undefined
  readonly read: DraftRead | undefined
  /** Draft problems already filtered by whether errors are shown; empty when there is no read. */
  readonly problems: readonly DraftProblem[]
  readonly serverProblems: ReadonlyMap<number, readonly MessageProblem[]>
  readonly extraProblems: readonly (MessageProblem & { readonly pointer?: string })[]
  readonly blocked: boolean
  readonly rawEmpty: boolean
  goTo(event: Event, id: number): void
}

const CONTROLS = 'input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])'

export function renderSummary(view: SummaryView, rendersFields = false): TemplateResult | typeof nothing {
  const { env, draft, read, prefix } = view
  const items: Array<{ id?: number; label?: string; message: string }> = []
  let supplied = false
  // A problem on a value the application supplies cannot be fixed here. A shown read-only field keeps its
  // link; a hidden one has no control to link to, so its entry names the field in plain text.
  const add = (id: number | undefined, pointer: string | undefined, message: string): void => {
    const mode = pointer === undefined ? 'editable' : modeAt(env.modes, pointer)
    if (mode !== 'editable') supplied = true
    const field = id === undefined || pointer === undefined || !draft ? undefined : findField(draft, pointer)
    // Date editors also need a link back from the summary after the chooser closes.
    const dated = field?.node.kind === 'string' && (field.node.format === 'date' || field.node.format === 'date-time')
    if (!dated && rendersFields && mode === 'editable' && field && pointer && read?.fieldAt.get(pointer) === id &&
        (field.key !== undefined || field.node.kind !== 'object')) return
    const label = field && pointer !== undefined
      ? fieldLabel(env, pointer, field.key, field.node, rowNumber(draft as DraftState, pointer))
      : undefined
    if (id !== undefined && mode !== 'hidden' && mode !== 'excluded') {
      items.push({ id, ...(label === undefined ? {} : { label }), message })
    } else {
      items.push({ message: label === undefined ? message : `${label}: ${message}` })
    }
  }
  if (read) {
    for (const problem of view.problems) add(problem.fieldId, problem.pointer, describeProblem(env.messages, problem))
    for (const [id, list] of view.serverProblems) {
      const pointer = draft ? fieldPointer(draft, id) : undefined
      for (const problem of list) add(id, pointer, describeProblem(env.messages, problem))
    }
  }
  for (const problem of view.extraProblems) add(undefined, problem.pointer, describeProblem(env.messages, problem))
  if (supplied) {
    items.push({
      message: env.formatMessage(formsMessages.supplied)
    })
  }
  if (view.blocked) {
    items.push({
      message: env.formatMessage(formsMessages.blocked)
    })
  }
  if (view.rawEmpty) {
    items.push({ message: env.formatMessage(formsMessages.rawEmpty) })
  }
  if (items.length === 0) return nothing
  return html`<div class="summary" id="summary" role="alert" tabindex="-1" aria-labelledby="${prefix}-summary-title">
    <h3 id="${prefix}-summary-title">
      ${env.formatMessage(formsMessages.summary)}
    </h3>
    <ul>
      ${items.map(
        item => html`<li>
          ${item.id === undefined
            ? item.message
            : html`<a href="#${prefix}-${item.id}" @click=${(event: Event) => view.goTo(event, item.id as number)}
                >${item.label === undefined ? '' : `${item.label}: `}${item.message}</a
              >`}
        </li>`
      )}
    </ul>
  </div>`
}

function rowNumber(draft: DraftState, pointer: string): number | undefined {
  const last = pointer.split('/').pop()
  if (last !== undefined && /^\d+$/.test(last) && findField(draft, pointer)?.key === undefined) return Number(last) + 1
  return undefined
}

/** Moves focus to the control of a field, preferring its widget. */
export function focusField(root: ParentNode, widgets: WidgetHost, id: number): void {
  if (widgets.focus(id)) return
  const target = root.querySelector<HTMLElement>(`[data-field="${id}"]`)
  const control = target?.matches('input,select,textarea,button')
    ? target
    : target?.querySelector<HTMLElement>(CONTROLS)
  ;(control ?? target)?.focus()
}

/**
 * Focuses the first invalid field, else the application renderer, else the summary or notice. The renderer
 * callback focuses it and may throw.
 */
export function focusFirstError(
  root: ParentNode,
  widgets: WidgetHost,
  focusRenderer: (() => boolean) | undefined
): void {
  const wrapper = root.querySelector<HTMLElement>('[data-invalid="true"]')
  if (wrapper) {
    const id = Number(wrapper.getAttribute('data-field'))
    if (Number.isSafeInteger(id) && widgets.focus(id)) return
    const control = wrapper.matches('input,select,textarea,button')
      ? wrapper
      : wrapper.querySelector<HTMLElement>(CONTROLS)
    if (control) {
      control.focus()
      return
    }
  }
  if (focusRenderer) {
    try {
      if (focusRenderer()) return
    } catch {
      /* fall through to the summary */
    }
  }
  root.querySelector<HTMLElement>('#summary, #notice')?.focus()
}
