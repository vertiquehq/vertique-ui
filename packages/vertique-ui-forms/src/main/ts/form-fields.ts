// Renders the fields of a <vertique-form> draft: groups, scalar controls, read-only values and array rows.

import { icon } from '@vertique/ui-components'
import { html, nothing, type TemplateResult } from 'lit'
import { live } from 'lit/directives/live.js'
import { repeat } from 'lit/directives/repeat.js'
import type { DraftField, DraftProblem, DraftRead, Mode } from './form-draft.js'
import { dateWidget, dateTimeWidget } from './date-widgets.js'
import { lookupHint } from './form-hints.js'
import { describeProblem, type MessageProblem } from './form-messages.js'
import { modeAt, writable } from './form-modes.js'
import {
  arrangeProperties,
  buildFieldState,
  enumLabel,
  fieldDescription,
  fieldLabel,
  pickWidget,
  type FormEnv
} from './form-model.js'
import type { WidgetHost } from './form-widget-host.js'
import type { ArrayNode } from './schema-compile.js'
import { LIMITS, appendPointer, readPointer } from './schema-values.js'
import { formsMessages } from './messages.js'

/** The edits field rendering may ask the form for. */
export interface FieldEdits {
  text(field: DraftField, text: string): void
  checked(field: DraftField, checked: boolean): void
  mode(field: DraftField, mode: Mode): void
  addRow(field: DraftField): void
  removeRow(array: DraftField, row: DraftField): void
  moveRow(array: DraftField, row: DraftField, delta: -1 | 1): void
  widget(field: DraftField, value: unknown, invalid: boolean | undefined): void
}

/** What field rendering reads from the form, and the edits it may ask for. */
export interface FieldView {
  readonly env: FormEnv
  readonly read: DraftRead
  readonly problems: readonly DraftProblem[]
  readonly prefix: string
  readonly disabled: boolean
  readonly widgets: WidgetHost
  readonly serverProblems: ReadonlyMap<number, readonly MessageProblem[]>
  readonly edit: FieldEdits
}

/** Whether a field is rendered at all: hidden and excluded values are supplied by the application. */
function shown(env: FormEnv, pointer: string): boolean {
  const mode = modeAt(env.modes, pointer)
  return mode === 'editable' || mode === 'readonly'
}

export function renderObject(view: FieldView, field: DraftField, pointer: string, root: boolean): TemplateResult {
  const env = view.env
  const children = (field.children ?? [])
    .map(child => ({ key: child.key as string, field: child }))
    .filter(child => shown(env, appendPointer(pointer, child.key)))
  const blocks = arrangeProperties(env, children, child => appendPointer(pointer, child.key))
  return html`${blocks.map(
    block => html`<fieldset class="plain">
      ${block.group === undefined ? nothing : html`<legend>${block.group}</legend>`}
      ${block.entries.map(entry => renderField(view, entry.item.field, entry.pointer, root ? 0 : 1))}
    </fieldset>`
  )}`
}

function renderField(
  view: FieldView,
  field: DraftField,
  pointer: string,
  depth: number,
  rowNumber?: number
): TemplateResult | typeof nothing {
  const { env, read } = view
  if (!shown(env, pointer)) return nothing
  const editable = modeAt(env.modes, pointer) === 'editable'
  const node = field.node
  const base = `${view.prefix}-${field.id}`
  const label = fieldLabel(env, pointer, field.key, node, rowNumber)
  const messages = messagesFor(view, field)
  const invalid = messages.length > 0
  const description = fieldDescription(env, pointer, node)
  const hint = lookupHint(env.hints, pointer)
  const widget = field.locked ? undefined : pickWidget(env, pointer, node)
  const useWidget = widget !== undefined && !view.widgets.failed(field.id) && field.mode === 'value'
  const builtInDate = useWidget && (widget.widget === dateWidget || widget.widget === dateTimeWidget)
  const help = builtInDate ? undefined : helpText(env, node, hint?.members.unit)
  const modeId = `${base}-mode`
  const options = modeOptions(field)
  const mode = writable(env.modes, pointer) && options.length > 1 ? modeSelect(view, field, label, modeId, options) : nothing
  const errors = html`<div class="field-error" id="${base}-err" ?hidden=${!invalid}>
    ${messages.map(message => html`<p>${message}</p>`)}
  </div>`
  const descriptionBlock = html`<p class="help" id="${base}-desc" ?hidden=${description === undefined && help === undefined}>
    ${[description, help].filter(part => part !== undefined).join(' ')}
  </p>`

  if (node.kind === 'object') {
    return html`<fieldset class="group" data-field=${field.id} data-invalid=${invalid ? 'true' : 'false'} id=${base}>
      <legend>${label}${mark(field)}</legend>
      ${descriptionBlock} ${mode}
      ${field.mode === 'value'
        ? renderObject(view, field, pointer, false)
        : editable
          ? nothing
          : html`<p class="muted">${modeName(env, field.mode)}</p>`}
      ${errors}
    </fieldset>`
  }
  if (node.kind === 'array') {
    return renderArray(view, field, pointer, label, base, mode, descriptionBlock, errors, invalid, editable)
  }
  const controlId = field.mode === 'value' || !editable ? `${base}-ctl` : modeId
  let control: TemplateResult | typeof nothing = nothing
  if (field.mode === 'value') {
    if (useWidget && widget) {
      const found = readPointer(read.value, pointer)
      const state = buildFieldState(env, {
        pointer,
        label,
        ...(description === undefined ? {} : { description }),
        node,
        required: field.required,
        display: !editable,
        value: found.found ? found.value : undefined,
        disabled: view.disabled || !editable,
        messages,
        ids: { input: controlId, description: `${base}-desc`, error: `${base}-err` },
        root: read.value
      })
      if (state) {
        view.widgets.request(field.id, {
          widget: widget.widget,
          state,
          emit: (value, invalidEntry) => view.edit.widget(field, value, invalidEntry)
        })
        control = html`<div class="widget" data-vq-widget=${field.id}></div>`
      }
    }
    if (control === nothing) {
      control = editable
        ? scalarControl(view, field, pointer, controlId, base, invalid)
        : readonlyControl(view, field, pointer, controlId, base, invalid)
    }
  } else if (!editable) {
    control = readonlyControl(view, field, pointer, controlId, base, invalid)
  }
  return html`<div class="field" data-field=${field.id} data-invalid=${invalid ? 'true' : 'false'} id=${base}>
    <label for=${controlId}>${label}${mark(field)}</label>
    ${descriptionBlock}
    <div class="control">${mode} ${control}</div>
    ${errors}
  </div>`
}

function mark(field: DraftField): TemplateResult | typeof nothing {
  return field.required ? html`<span class="required-mark" aria-hidden="true">*</span>` : nothing
}

function helpText(env: FormEnv, node: DraftField['node'], unit: unknown): string | undefined {
  const parts: string[] = []
  if (node.kind === 'number' || node.kind === 'integer') {
    const min = node.minimum ?? node.exclusiveMinimum
    const max = node.maximum ?? node.exclusiveMaximum
    if (min !== undefined && max !== undefined) {
      parts.push(env.formatMessage(formsMessages.helpRange, { min: env.format(min), max: env.format(max) }))
    } else if (min !== undefined) {
      parts.push(env.formatMessage(formsMessages.helpMin, { min: env.format(min) }))
    } else if (max !== undefined) {
      parts.push(env.formatMessage(formsMessages.helpMax, { max: env.format(max) }))
    }
  } else if (node.kind === 'string') {
    if (node.format === 'date-time') {
      parts.push(env.formatMessage(formsMessages.helpDateTime))
    } else if (node.maxLength !== undefined) {
      parts.push(env.formatMessage(formsMessages.helpMaxLength, { max: node.maxLength }))
    }
  }
  if (typeof unit === 'string' && unit.length > 0) parts.push(unit)
  return parts.length > 0 ? parts.join(' ') : undefined
}

function modeOptions(field: DraftField): Mode[] {
  const out: Mode[] = []
  if (!field.required) out.push('absent')
  if (field.node.kind !== 'unsupported' && field.node.nullable) out.push('null')
  out.push('value')
  return out
}

function modeName(env: FormEnv, mode: Mode): string {
  switch (mode) {
    case 'absent':
      return env.formatMessage(formsMessages.modeAbsent)
    case 'null':
      return env.formatMessage(formsMessages.modeNull)
    default:
      return env.formatMessage(formsMessages.modeValue)
  }
}

function modeSelect(view: FieldView, field: DraftField, label: string, id: string, options: Mode[]): TemplateResult {
  const env = view.env
  const names: Record<Mode, string> = {
    absent: modeName(env, 'absent'),
    null: modeName(env, 'null'),
    value: modeName(env, 'value')
  }
  return html`<select
    class="mode"
    id=${id}
    aria-label=${env.formatMessage(formsMessages.modeLabel, { label })}
    ?disabled=${view.disabled}
    @change=${(event: Event) => view.edit.mode(field, (event.target as HTMLSelectElement).value as Mode)}
  >
    ${options.map(mode => html`<option value=${mode} ?selected=${field.mode === mode}>${names[mode]}</option>`)}
  </select>`
}

function scalarControl(
  view: FieldView,
  field: DraftField,
  pointer: string,
  id: string,
  base: string,
  invalid: boolean
): TemplateResult {
  const { env, edit } = view
  const node = field.node
  const common = {
    describedby: `${base}-desc ${base}-err`,
    invalid: invalid ? 'true' : 'false'
  }
  if (node.kind === 'unsupported') return html`<span class="muted">${env.formatMessage(formsMessages.errorUnsupported)}</span>`
  if (field.locked) {
    return html`<span class="muted" id=${id} tabindex="0"
      >${env.formatMessage(formsMessages.locked)}</span
    >`
  }
  if ('enumValues' in node && node.enumValues) {
    const values = node.enumValues
    return html`<select
      id=${id}
      aria-describedby=${common.describedby}
      aria-invalid=${common.invalid}
      aria-required=${field.required ? 'true' : 'false'}
      ?disabled=${view.disabled}
      @change=${(event: Event) => edit.text(field, (event.target as HTMLSelectElement).value)}
    >
      <option value="" ?selected=${field.text === ''}>${env.formatMessage(formsMessages.choose)}</option>
      ${values.map(
        (value, index) =>
          html`<option value=${String(index)} ?selected=${field.text === String(index)}>${enumLabel(env, pointer, value)}</option>`
      )}
    </select>`
  }
  if (node.kind === 'boolean') {
    return html`<input
      type="checkbox"
      id=${id}
      aria-describedby=${common.describedby}
      aria-invalid=${common.invalid}
      .checked=${live(field.checked)}
      ?disabled=${view.disabled}
      @change=${(event: Event) => edit.checked(field, (event.target as HTMLInputElement).checked)}
    />`
  }
  const numeric = node.kind === 'number' || node.kind === 'integer' || (node.kind === 'string' && node.format === 'decimal')
  const hint = lookupHint(env.hints, pointer)
  if (node.kind === 'string' && !numeric && (hint?.widget === 'textarea' || hint?.members.multiline === true)) {
    return html`<textarea
      id=${id}
      aria-describedby=${common.describedby}
      aria-invalid=${common.invalid}
      aria-required=${field.required ? 'true' : 'false'}
      .value=${live(field.text)}
      ?disabled=${view.disabled}
      @input=${(event: Event) => edit.text(field, (event.target as HTMLTextAreaElement).value)}
    ></textarea>`
  }
  const type = node.kind === 'string' && node.format === 'date' ? 'date' : 'text'
  const placeholder =
    hint?.placeholder ??
    (node.kind === 'string' && node.format === 'date-time'
      ? env.formatMessage(formsMessages.placeholderDateTime)
      : undefined)
  return html`<input
    type=${type}
    id=${id}
    inputmode=${numeric ? (node.kind === 'integer' ? 'numeric' : 'decimal') : nothing}
    autocomplete="off"
    placeholder=${placeholder ?? nothing}
    aria-describedby=${common.describedby}
    aria-invalid=${common.invalid}
    aria-required=${field.required ? 'true' : 'false'}
    .value=${live(field.text)}
    ?disabled=${view.disabled}
    @input=${(event: Event) => edit.text(field, (event.target as HTMLInputElement).value)}
  />`
}

/**
 * A value the application supplies, shown but not edited. A read-only text control keeps the value focusable
 * and announced with its label, description and errors; a disabled control would not.
 */
function readonlyControl(
  view: FieldView,
  field: DraftField,
  pointer: string,
  id: string,
  base: string,
  invalid: boolean
): TemplateResult {
  const env = view.env
  const node = field.node
  let text: string
  if (field.mode !== 'value') text = modeName(env, field.mode)
  else if (node.kind === 'unsupported') text = env.formatMessage(formsMessages.errorUnsupported)
  else if (field.locked) text = env.formatMessage(formsMessages.locked)
  else if ('enumValues' in node && node.enumValues) {
    const chosen = node.enumValues[Number(field.text)]
    text = field.text === '' || chosen === undefined ? '' : enumLabel(env, pointer, chosen)
  } else if (node.kind === 'boolean') text = field.checked ? env.formatMessage(formsMessages.yes) : env.formatMessage(formsMessages.no)
  else text = field.text
  const hint = lookupHint(env.hints, pointer)
  const common = { describedby: `${base}-desc ${base}-err`, invalid: invalid ? 'true' : 'false' }
  if (node.kind === 'string' && (hint?.widget === 'textarea' || hint?.members.multiline === true)) {
    return html`<textarea
      id=${id}
      readonly
      aria-readonly="true"
      aria-describedby=${common.describedby}
      aria-invalid=${common.invalid}
      .value=${live(text)}
    ></textarea>`
  }
  return html`<input
    type="text"
    id=${id}
    readonly
    aria-readonly="true"
    autocomplete="off"
    aria-describedby=${common.describedby}
    aria-invalid=${common.invalid}
    .value=${live(text)}
  />`
}

function renderArray(
  view: FieldView,
  field: DraftField,
  pointer: string,
  label: string,
  base: string,
  mode: TemplateResult | typeof nothing,
  description: TemplateResult,
  errors: TemplateResult,
  invalid: boolean,
  editable: boolean
): TemplateResult {
  const env = view.env
  const node = field.node as ArrayNode
  const rows = field.rows ?? []
  const cap = Math.min(LIMITS.arrayItems, node.maxItems ?? LIMITS.arrayItems)
  const full = rows.length >= cap
  // Rows holding supplied values keep their place: adding, removing or moving one would change them.
  const structural = writable(env.modes, pointer)
  return html`<fieldset class="group" data-field=${field.id} data-invalid=${invalid ? 'true' : 'false'} id=${base}>
    <legend>${label}${mark(field)}</legend>
    ${description} ${mode}
    ${field.mode === 'value'
      ? html`<ol class="rows" aria-label=${label}>
            ${repeat(
              rows,
              row => row.id,
              (row, index) => renderRow(view, field, row, index, pointer, label, rows.length, structural)
            )}
          </ol>
          ${rows.length === 0
            ? html`<p class="muted">${env.formatMessage(formsMessages.noItems)}</p>`
            : nothing}
          ${structural ? rowAdd(view, field, label, full, cap) : nothing}`
      : editable
        ? nothing
        : html`<p class="muted">${modeName(env, field.mode)}</p>`}
    ${errors}
  </fieldset>`
}

function rowAdd(view: FieldView, field: DraftField, label: string, full: boolean, cap: number): TemplateResult {
  const env = view.env
  return html`<div>
            <button
              type="button"
              data-add=${field.id}
              ?disabled=${view.disabled || full}
              @click=${() => view.edit.addRow(field)}
            >
              ${icon('plus')}
              <span>${env.formatMessage(formsMessages.rowAdd, { label })}</span>
            </button>
          </div>
          ${full
            ? html`<p class="help">
                ${env.formatMessage(formsMessages.rowLimit, { count: cap })}
              </p>`
            : nothing}`
}

function renderRow(
  view: FieldView,
  array: DraftField,
  row: DraftField,
  index: number,
  pointer: string,
  arrayLabel: string,
  count: number,
  structural: boolean
): TemplateResult | typeof nothing {
  const env = view.env
  const rowPointer = appendPointer(pointer, index)
  if (!shown(env, rowPointer)) return nothing
  const number = index + 1
  const name = env.formatMessage(formsMessages.rowName, { label: arrayLabel, number })
  return html`<li class="row-item" data-row=${row.id}>
    ${structural ? rowActions(view, array, row, index, name, count) : nothing}
    ${row.node.kind === 'object'
      ? html`<fieldset class="group">
          <legend>${name}</legend>
          ${renderObject(view, row, rowPointer, false)}
        </fieldset>`
      : renderField(view, row, rowPointer, 1, number)}
  </li>`
}

function rowActions(view: FieldView, array: DraftField, row: DraftField, index: number, name: string, count: number): TemplateResult {
  const { env, edit } = view
  return html`<div class="row-actions" role="group" aria-label=${name}>
      <button
        type="button"
        class="quiet"
        data-move="-1"
        ?disabled=${view.disabled || index === 0}
        aria-label=${env.formatMessage(formsMessages.rowUp, { name })}
        @click=${() => edit.moveRow(array, row, -1)}
      >
        ${icon('chevron-up')}
      </button>
      <button
        type="button"
        class="quiet"
        data-move="1"
        ?disabled=${view.disabled || index === count - 1}
        aria-label=${env.formatMessage(formsMessages.rowDown, { name })}
        @click=${() => edit.moveRow(array, row, 1)}
      >
        ${icon('chevron-down')}
      </button>
      <button
        type="button"
        class="quiet"
        ?disabled=${view.disabled}
        aria-label=${env.formatMessage(formsMessages.rowRemove, { name })}
        @click=${() => edit.removeRow(array, row)}
      >
        ${icon('trash-2')}
      </button>
    </div>`
}

function messagesFor(view: FieldView, field: DraftField): string[] {
  const { env } = view
  const out: string[] = []
  for (const problem of view.problems) {
    if (problem.fieldId === field.id) out.push(describeProblem(env.messages, problem))
  }
  for (const problem of view.serverProblems.get(field.id) ?? []) out.push(describeProblem(env.messages, problem))
  return [...new Set(out)]
}
