// <vertique-form>: a generated, validated input form for a JSON Schema. The parent owns submission; this
// element only edits a draft, validates it and returns the exact value.

import { defineElement, type UiContext } from '@vertique/ui-core'
import type { FieldIssue } from '@vertique/ui-core/transport'
import { withUiContext, confirmAction, icon, sharedStyles } from '@vertique/ui-components'
import { LitElement, html, nothing, type PropertyDeclarations, type TemplateResult } from 'lit'
import { live } from 'lit/directives/live.js'
import { repeat } from 'lit/directives/repeat.js'
import {
  addRow,
  applyValue,
  createDraft,
  fieldPointer,
  findField,
  isDirty,
  moveRow,
  readDraft,
  removeRow,
  setMode,
  signature,
  type DraftField,
  type DraftProblem,
  type DraftRead,
  type DraftState,
  type Mode
} from './form-draft.js'
import { lookupHint } from './form-hints.js'
import { isExcluded, modeAt, writable, type FieldModes } from './form-modes.js'
import { describeProblem, describeReason, type MessageProblem } from './form-messages.js'
import {
  arrangeProperties,
  buildFieldState,
  compileCached,
  createEnv,
  enumLabel,
  fieldDescription,
  fieldLabel,
  pickWidget,
  type FormEnv
} from './form-model.js'
import { numberInfo, type NumberInfo } from './form-number.js'
import { formStyles } from './form-styles.js'
import { WidgetHost } from './form-widget-host.js'
import type {
  FieldRegistry,
  FormProblemView,
  FormRenderer,
  FormRendererContext,
  FormRendererHandle,
  LabelResolver
} from './form-types.js'
import type { ArrayNode, CompiledSchema, ObjectNode } from './schema-compile.js'
import { LIMITS, appendPointer, cloneJson, contentKey, readPointer } from './schema-values.js'

export type FormValidation = { valid: true; value: unknown } | { valid: false }

export type FormState = 'empty' | 'void' | 'unknown' | 'unsupported' | 'ready' | 'raw'

/** A snapshot of the data and presentation options used to render a form. */
export interface FormInput {
  /** The JSON Schema of the value. Without one the form shows nothing, or an explanation when `expected`. */
  readonly schema?: unknown
  /** Prefill for the draft. */
  readonly values?: unknown
  /** Display hints keyed by JSON Pointer. They never change validation. */
  readonly hints?: unknown
  /**
   * Values the application supplies, keyed by JSON Pointer: `readonly`, `hidden` or `excluded`. Set by the
   * host's own code, never from hints. A change re-renders the form and keeps the draft.
   */
  readonly fieldModes?: unknown
  /** Named field widgets that hints can ask for. */
  readonly fields?: FieldRegistry | undefined
  /** Application labels for fields and enumeration values. */
  readonly labels?: LabelResolver | undefined
  /** A trusted application renderer that takes over the body of the form. */
  readonly renderer?: FormRenderer | undefined
  /** A change starts a new draft and a fresh renderer. */
  readonly identity?: string | undefined
  /** Whether a change of `values` starts a new draft. Defaults to true. */
  readonly watchValues?: boolean | undefined
  /** The form takes no input. */
  readonly noInput?: boolean | undefined
  /** An input is expected, so a missing schema is explained instead of leaving the form empty. */
  readonly expected?: boolean | undefined
  /** A change in any element starts a new draft. Compared with `===`. */
  readonly scope?: readonly unknown[] | undefined
}

export interface FormElement extends HTMLElement {
  context?: UiContext
  schema?: unknown
  values?: unknown
  hints?: unknown
  fieldModes?: FieldModes
  fields?: FieldRegistry
  labels?: LabelResolver
  renderer?: FormRenderer
  identity?: string
  noInput?: boolean
  expected?: boolean
  issues?: readonly FieldIssue[]
  disabled: boolean
  readonly dirty: boolean
  validate(): Promise<FormValidation>
  reset(): void
  /** True when nothing is dirty or the user confirms losing the draft. Call before replacing the form. */
  confirmDiscard(): Promise<boolean>
}

interface ServerProblem extends MessageProblem {
  readonly pointer?: string
}

const MAX_ISSUES = 100

let instances = 0

/** The first editable control inside a row, ignoring the row's own action buttons. */
function rowControl(rowId: number): string {
  return `[data-row="${rowId}"] :is(input,select,textarea)`
}

class FormView extends withUiContext(LitElement, host => host.requestUpdate()) {
  static override styles = [...sharedStyles(), ...formStyles()]
  static override properties: PropertyDeclarations = {
    context: { attribute: false, noAccessor: true },
    schema: { attribute: false },
    values: { attribute: false },
    hints: { attribute: false },
    fieldModes: { attribute: false },
    fields: { attribute: false },
    labels: { attribute: false },
    renderer: { attribute: false },
    identity: { attribute: false },
    noInput: { attribute: false },
    expected: { attribute: false },
    issues: { attribute: false },
    disabled: { type: Boolean, reflect: true }
  }

  declare schema: unknown
  declare values: unknown
  declare hints: unknown
  declare fieldModes: FieldModes | undefined
  declare fields: FieldRegistry | undefined
  declare labels: LabelResolver | undefined
  declare renderer: FormRenderer | undefined
  declare identity: string | undefined
  declare noInput: boolean | undefined
  declare expected: boolean | undefined
  declare issues: readonly FieldIssue[] | undefined
  declare disabled: boolean

  constructor() {
    super()
    this.disabled = false
  }

  readonly #prefix = `vqf${++instances}`
  readonly #widgets = new WidgetHost(() => this.requestUpdate())
  #state: FormState = 'empty'
  #compiled: CompiledSchema | undefined
  #draft: DraftState | undefined
  #infoCache: { sample: string; info: NumberInfo } | undefined
  #showErrors = false
  #snapshot: { fieldAt: ReadonlyMap<string, number> } | undefined
  readonly #edited = new Set<number>()
  readonly #serverProblems = new Map<number, ServerProblem[]>()
  #extraProblems: ServerProblem[] = []
  #blockedShown = false
  #rawValue: unknown
  #rawSet = false
  #raw = false
  #applied: { schemaKey: string; key: string; scope: readonly unknown[]; context: unknown } | undefined
  #appliedIssues: readonly FieldIssue[] | undefined
  #custom:
    | { renderer: FormRenderer; root: HTMLElement; handle: FormRendererHandle; key: string }
    | undefined
  #customFailed: string | undefined
  #pendingFocus: string[] | undefined
  #lastDirty = false
  #focusErrors = false

  /**
   * What the form is built from. The default reads this element's own properties. A subclass overrides it to
   * derive the input from richer properties; it is called often, so it must be cheap and must return stable
   * `fields` and `renderer` objects.
   */
  protected input(): FormInput {
    return {
      schema: this.schema,
      values: this.values,
      hints: this.hints,
      fieldModes: this.fieldModes,
      fields: this.fields,
      labels: this.labels,
      renderer: this.renderer,
      identity: this.identity,
      noInput: this.noInput,
      expected: this.expected,
      scope: [this.fields, this.labels, this.renderer]
    }
  }

  /** The event detail of `vertique-renderer-failed`. */
  protected rendererFailureDetail(): unknown {
    return {}
  }

  get dirty(): boolean {
    if (this.#draft) return isDirty(this.#draft)
    return this.#rawSet
  }

  // ---- lifecycle --------------------------------------------------------------------------------

  protected override onContextChanged(): void {
    this.#applied = undefined
    this.requestUpdate()
  }

  protected override onDisconnect(): void {
    this.#teardown()
    this.#applied = undefined
  }

  override connectedCallback(): void {
    super.connectedCallback()
    this.requestUpdate()
  }

  protected override willUpdate(): void {
    this.#resolve()
    if (this.issues !== this.#appliedIssues) {
      this.#appliedIssues = this.issues
      this.#applyIssues()
    }
  }

  protected override updated(): void {
    this.#syncRenderer()
    this.#widgets.reconcile(this.renderRoot)
    if (this.#pendingFocus) {
      const selectors = this.#pendingFocus
      this.#pendingFocus = undefined
      for (const selector of selectors) {
        const target = this.renderRoot.querySelector<HTMLElement>(`${selector}:not([disabled])`)
        if (target) {
          target.focus()
          break
        }
      }
    }
    if (this.#focusErrors) {
      this.#focusErrors = false
      this.#focusFirstError()
    }
    this.#announceDirty()
  }

  /** Number entry conventions of the current locale. Text typed earlier keeps the conventions it was typed with. */
  get #info(): NumberInfo {
    const locale = this.context?.locale
    if (!locale) return { decimal: '.', digits: new Map() }
    const sample = locale.number(1.5)
    if (this.#infoCache?.sample !== sample) {
      this.#infoCache = { sample, info: numberInfo(value => locale.number(value)) }
    }
    return this.#infoCache.info
  }

  #live(): boolean {
    return this.isConnected && this.context !== undefined && !this.context.signal.aborted
  }

  #teardown(): void {
    this.#disposeCustom()
    this.#widgets.reset()
    this.#draft = undefined
    this.#compiled = undefined
    this.#state = 'empty'
    this.#raw = false
    this.#rawSet = false
    this.#rawValue = undefined
    this.#showErrors = false
    this.#snapshot = undefined
    this.#edited.clear()
    this.#serverProblems.clear()
    this.#extraProblems = []
    this.#blockedShown = false
    this.#customFailed = undefined
  }

  #resolve(): void {
    const input = this.input()
    // Content decides identity, so a refresh that re-supplies an equal schema keeps the draft, while a
    // changed schema, or changed prefill when the caller watches values, starts a new one.
    const schemaKey = contentKey(input.schema)
    const key = JSON.stringify([input.identity ?? null, input.watchValues === false ? null : contentKey(input.values)])
    const scope = input.scope ?? []
    const applied = this.#applied
    if (
      applied &&
      applied.schemaKey === schemaKey &&
      applied.key === key &&
      sameScope(applied.scope, scope) &&
      applied.context === this.context
    ) {
      return
    }
    const wasDirty = this.dirty
    this.#teardown()
    this.#applied = { schemaKey, key, scope, context: this.context }
    if (wasDirty) this.emit('vertique-form-discarded', {})
    this.#build()
    this.#announceState()
  }

  /** Builds the draft for the current inputs. Used on a change of inputs and by reset(). */
  #build(): void {
    this.#draft = undefined
    this.#compiled = undefined
    this.#raw = false
    this.#state = 'empty'
    if (!this.#live()) return
    const input = this.input()
    if (input.noInput === true) {
      this.#state = 'void'
      return
    }
    const document = input.schema
    const renderer = this.#renderer()
    if (document === undefined) {
      if (renderer) {
        this.#state = 'raw'
        this.#raw = true
      } else {
        this.#state = input.expected === true ? 'unknown' : 'empty'
      }
      return
    }
    const compiled = compileCached(document)
    this.#compiled = compiled
    if (compiled.writable && compiled.root?.kind === 'object') {
      this.#draft = createDraft(compiled.root as ObjectNode, input.values, this.#info)
      this.#state = 'ready'
    } else if (renderer) {
      this.#state = 'raw'
      this.#raw = true
    } else {
      this.#state = 'unsupported'
    }
  }

  #renderer(): FormRenderer | undefined {
    return this.#live() ? this.input().renderer : undefined
  }

  #announceState(): void {
    this.emit('vertique-form-state', { state: this.#state })
  }

  #announceDirty(): void {
    const dirty = this.dirty
    if (dirty !== this.#lastDirty) {
      this.#lastDirty = dirty
      this.emit('vertique-form-dirty', { dirty })
    }
  }

  // ---- public methods ---------------------------------------------------------------------------

  async validate(): Promise<FormValidation> {
    if (!this.#live()) return { valid: false }
    switch (this.#state) {
      case 'void':
        return { valid: true, value: undefined }
      case 'ready': {
        const draft = this.#draft as DraftState
        let extra = true
        const handle = this.#custom?.handle
        if (handle?.validate) {
          try {
            extra = handle.validate() !== false
          } catch {
            extra = false
          }
        }
        const read = this.#read(draft)
        this.#snapshot = { fieldAt: read.fieldAt }
        this.#edited.clear()
        this.#serverProblems.clear()
        this.#extraProblems = []
        this.#showErrors = true
        this.#blockedShown = read.blocked
        if (read.problems.length > 0 || read.blocked || !extra) {
          this.#focusErrors = true
          this.requestUpdate()
          await this.updateComplete
          return { valid: false }
        }
        this.requestUpdate()
        return { valid: true, value: read.value }
      }
      case 'raw': {
        const handle = this.#custom?.handle
        let extra = this.#rawSet
        if (extra && handle?.validate) {
          try {
            extra = handle.validate() !== false
          } catch {
            extra = false
          }
        }
        if (!extra) {
          this.#showErrors = true
          this.#focusErrors = true
          this.requestUpdate()
          await this.updateComplete
          return { valid: false }
        }
        return { valid: true, value: this.#rawValue }
      }
      default:
        this.#showErrors = true
        this.#focusErrors = true
        this.requestUpdate()
        await this.updateComplete
        return { valid: false }
    }
  }

  reset(): void {
    if (!this.#live()) return
    this.#widgets.reset()
    this.#disposeCustom()
    this.#customFailed = undefined
    this.#showErrors = false
    this.#snapshot = undefined
    this.#edited.clear()
    this.#serverProblems.clear()
    this.#extraProblems = []
    this.#blockedShown = false
    this.#rawSet = false
    this.#rawValue = undefined
    this.#build()
    this.requestUpdate()
  }

  async confirmDiscard(): Promise<boolean> {
    if (!this.dirty) return true
    return confirmAction(this, {
      title: this.t('forms.discard.title', 'Discard what you entered?'),
      description: this.t(
        'forms.discard.description',
        'Changing this permanently discards the values you have entered.'
      ),
      confirm: this.t('forms.discard.confirm', 'Discard'),
      cancel: this.t('forms.discard.cancel', 'Keep editing'),
      danger: true
    })
  }

  // ---- server issues ----------------------------------------------------------------------------

  #applyIssues(): void {
    this.#serverProblems.clear()
    this.#extraProblems = []
    const issues = this.issues
    if (!issues || issues.length === 0) return
    const snapshot = this.#snapshot
    const draft = this.#draft
    let matched = false
    for (const issue of issues.slice(0, MAX_ISSUES)) {
      const problem: ServerProblem = {
        ...(typeof issue.type === 'string' ? { type: issue.type } : {}),
        ...(issue.args && typeof issue.args === 'object' ? { args: issue.args } : {})
      }
      const inBody = issue.location === undefined || issue.location === 'body'
      if (!inBody || issue.pointer === undefined || !snapshot || !draft) {
        this.#extraProblems.push(inBody && issue.pointer !== undefined ? { ...problem, pointer: issue.pointer } : problem)
        continue
      }
      const id = snapshot.fieldAt.get(issue.pointer)
      if (id === undefined || fieldPointer(draft, id) === undefined) {
        this.#extraProblems.push({ ...problem, pointer: issue.pointer })
        continue
      }
      if (this.#edited.has(id)) continue
      const list = this.#serverProblems.get(id) ?? []
      list.push({ ...problem, pointer: issue.pointer })
      this.#serverProblems.set(id, list)
      matched = true
    }
    this.#showErrors = true
    if (matched || this.#extraProblems.length > 0) this.#focusErrors = true
  }

  // ---- editing ----------------------------------------------------------------------------------

  #touch(id: number | undefined, structural = false): void {
    if (id !== undefined) {
      this.#edited.add(id)
      this.#serverProblems.delete(id)
    }
    if (structural) {
      // Rows keep their identity, so only the problems of fields that no longer exist are dropped.
      const draft = this.#draft
      for (const known of [...this.#serverProblems.keys()]) {
        if (!draft || fieldPointer(draft, known) === undefined) this.#serverProblems.delete(known)
      }
    }
    this.requestUpdate()
  }

  #setText(field: DraftField, text: string): void {
    if (field.text === text) return
    field.text = text
    field.info = this.#info
    delete field.widgetInvalid
    this.#touch(field.id)
  }

  #setChecked(field: DraftField, checked: boolean): void {
    field.checked = checked
    this.#touch(field.id)
  }

  #setMode(field: DraftField, mode: Mode): void {
    setMode(field, mode)
    this.#touch(field.id)
  }

  #addRow(field: DraftField): void {
    if (!this.#draft) return
    const row = addRow(this.#draft, field, this.#info)
    if (!row) return
    this.#pendingFocus = [rowControl(row.id), `[data-add="${field.id}"]`]
    this.#touch(field.id, true)
  }

  #removeRow(array: DraftField, row: DraftField): void {
    const index = removeRow(array, row.id)
    const neighbour = (array.rows ?? [])[Math.min(index, (array.rows ?? []).length - 1)]
    this.#pendingFocus = neighbour ? [rowControl(neighbour.id), `[data-add="${array.id}"]`] : [`[data-add="${array.id}"]`]
    this.#touch(array.id, true)
  }

  #moveRow(array: DraftField, row: DraftField, delta: -1 | 1): void {
    if (moveRow(array, row.id, delta)) {
      this.#pendingFocus = [`[data-row="${row.id}"] [data-move="${delta}"]`, `[data-row="${row.id}"] [data-move="${-delta}"]`, rowControl(row.id)]
      this.#touch(array.id, true)
    }
  }

  #widgetEmit(field: DraftField, value: unknown, invalid: boolean | undefined): void {
    if (this.disabled || !this.#draft) return
    const pointer = fieldPointer(this.#draft, field.id)
    if (pointer === undefined || !writable(this.#env().modes, pointer)) return
    if (invalid) {
      field.widgetInvalid = true
      this.#touch(field.id)
      return
    }
    if (value === undefined) {
      delete field.widgetInvalid
      if (field.required) {
        field.text = ''
        field.mode = 'value'
      } else {
        field.mode = 'absent'
      }
      this.#touch(field.id)
      return
    }
    const before = signature(field)
    if (applyValue(this.#draft, field, value, this.#info)) {
      if (signature(field) !== before) this.#touch(field.id)
    } else {
      field.widgetInvalid = true
      this.#touch(field.id)
    }
  }

  // ---- application form renderer ----------------------------------------------------------------

  #syncRenderer(): void {
    const renderer = this.#renderer()
    const key = this.input().identity ?? ''
    if (!renderer || (this.#state !== 'ready' && this.#state !== 'raw') || this.#customFailed === key) {
      this.#disposeCustom()
      return
    }
    if (this.#custom && (this.#custom.renderer !== renderer || this.#custom.key !== key)) {
      this.#disposeCustom()
    }
    const locale = this.context?.locale
    if (!locale) return
    if (!this.#custom) {
      const root = document.createElement('div')
      root.slot = 'renderer'
      this.append(root)
      try {
        const handle = renderer.mount(root, this.#rendererContext())
        this.#custom = { renderer, root, handle, key }
      } catch {
        root.remove()
        this.#failRenderer(key)
        return
      }
    }
    try {
      this.#custom.handle.render(this.#rendererContext())
    } catch {
      this.#failRenderer(key)
    }
  }

  #rendererContext(): FormRendererContext {
    const locale = (this.context as UiContext).locale
    const env = this.#env()
    const problems: FormProblemView[] = []
    let draft: unknown
    if (this.#draft) {
      const read = this.#read(this.#draft)
      draft = read.value
      for (const problem of this.#problemsOf(read)) {
        problems.push({ pointer: problem.pointer, message: describeProblem(env.messages, problem) })
      }
    } else {
      draft = this.#rawValue
    }
    const copy = cloneJson(draft)
    return {
      locale,
      draft: copy.ok ? copy.value : undefined,
      problems,
      disabled: this.disabled,
      update: (pointer, value) => this.#rendererUpdate(pointer, value)
    }
  }

  #rendererUpdate(pointer: string, value: unknown): boolean {
    if (this.disabled || !this.#live()) return false
    const copy = cloneJson(value)
    if (!copy.ok) return false
    if (this.#state === 'raw') {
      // Without a supported schema the form cannot tell which part of the value is supplied, so it accepts none.
      if (pointer !== '' || !writable(this.#env().modes, '')) return false
      this.#rawValue = copy.value
      this.#rawSet = true
      this.#touch(undefined, true)
      return true
    }
    const draft = this.#draft
    if (!draft || !writable(this.#env().modes, pointer)) return false
    const field = findField(draft, pointer)
    if (!field) return false
    const before = signature(field)
    if (!applyValue(draft, field, copy.value, this.#info)) return false
    if (signature(field) !== before) this.#touch(field.id, field.node.kind === 'object' || field.node.kind === 'array')
    return true
  }

  #failRenderer(key: string): void {
    this.#disposeCustom()
    this.#customFailed = key
    this.emit('vertique-renderer-failed', this.rendererFailureDetail())
    if (this.#state === 'raw') this.#state = 'unsupported'
    this.requestUpdate()
  }

  #disposeCustom(): void {
    const custom = this.#custom
    if (!custom) return
    this.#custom = undefined
    try {
      custom.handle.dispose()
    } catch {
      /* removed regardless */
    }
    custom.root.remove()
  }

  // ---- problems ---------------------------------------------------------------------------------

  #env(): FormEnv {
    const input = this.input()
    return createEnv((key, english, args) => this.t(key, english, args), this.context, {
      hints: input.hints,
      fieldModes: input.fieldModes,
      fields: input.fields,
      labels: input.labels
    })
  }

  /** Reads the draft, leaving out the fields the host excludes. */
  #read(draft: DraftState, env: FormEnv = this.#env()): DraftRead {
    return readDraft(draft, pointer => isExcluded(env.modes, pointer))
  }

  #problemsOf(read: DraftRead): readonly DraftProblem[] {
    return this.#showErrors ? read.problems : []
  }

  #messagesFor(env: FormEnv, field: DraftField, problems: readonly DraftProblem[]): string[] {
    const out: string[] = []
    for (const problem of problems) {
      if (problem.fieldId === field.id) out.push(describeProblem(env.messages, problem))
    }
    for (const problem of this.#serverProblems.get(field.id) ?? []) out.push(describeProblem(env.messages, problem))
    return [...new Set(out)]
  }

  #focusFirstError(): void {
    const wrapper = this.renderRoot.querySelector<HTMLElement>('[data-invalid="true"]')
    if (wrapper) {
      const id = Number(wrapper.getAttribute('data-field'))
      if (Number.isSafeInteger(id) && this.#widgets.focus(id)) return
      const control = wrapper.matches('input,select,textarea,button')
        ? wrapper
        : wrapper.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])')
      if (control) {
        control.focus()
        return
      }
    }
    if (this.#custom?.handle.focus) {
      try {
        this.#custom.handle.focus()
        return
      } catch {
        /* fall through to the summary */
      }
    }
    this.renderRoot.querySelector<HTMLElement>('#summary, #notice')?.focus()
  }

  // ---- rendering --------------------------------------------------------------------------------

  protected override render(): TemplateResult | typeof nothing {
    if (!this.#live()) return nothing
    const env = this.#env()
    switch (this.#state) {
      case 'empty':
        return nothing
      case 'void':
        return html`<p class="muted">${this.t('forms.noInput', 'This needs no further input.')}</p>`
      case 'unknown':
        return html`<div class="notice" id="notice" role="status" tabindex="-1">
          ${this.t(
            'forms.unknown',
            'The input for this is not described, so it cannot be completed here.'
          )}
        </div>`
      case 'unsupported':
        return this.#unsupported(env)
      case 'raw':
        return html`<div class="form">${this.#summary(env, undefined)}<slot name="renderer"></slot></div>`
      default:
        return this.#ready(env)
    }
  }

  #unsupported(env: FormEnv): TemplateResult {
    const reasons = (this.#compiled?.problems ?? []).slice(0, 5)
    const unique = [...new Set(reasons.map(problem => describeReason(env.t, problem.reason)))]
    return html`<div class="notice" id="notice" role="status" tabindex="-1">
      <p>
        ${this.t(
          'forms.unsupported',
          'This input cannot be generated safely, so it cannot be completed here.'
        )}
      </p>
      ${unique.length > 0 ? html`<ul class="reasons">${unique.map(text => html`<li>${text}</li>`)}</ul>` : nothing}
    </div>`
  }

  #ready(env: FormEnv): TemplateResult {
    const draft = this.#draft as DraftState
    this.#widgets.begin()
    const read = this.#read(draft, env)
    const problems = this.#problemsOf(read)
    const slotted = this.#custom !== undefined || (this.#renderer() !== undefined && this.#customFailed !== (this.input().identity ?? ''))
    return html`<div class="form" part="form">
      ${this.#summary(env, read)}
      ${slotted
        ? html`<slot name="renderer"></slot>`
        : this.#object(env, draft.root, '', read, problems, true)}
    </div>`
  }

  #summary(env: FormEnv, read: DraftRead | undefined): TemplateResult | typeof nothing {
    const draft = this.#draft
    const items: Array<{ id?: number; label?: string; message: string }> = []
    let supplied = false
    // A problem on a value the application supplies cannot be fixed here. A shown read-only field keeps its
    // link; a hidden one has no control to link to, so its entry names the field in plain text.
    const add = (id: number | undefined, pointer: string | undefined, message: string): void => {
      const mode = pointer === undefined ? 'editable' : modeAt(env.modes, pointer)
      if (mode !== 'editable') supplied = true
      const field = id === undefined || pointer === undefined || !draft ? undefined : findField(draft, pointer)
      const label = field && pointer !== undefined
        ? fieldLabel(env, pointer, field.key, field.node, this.#rowNumber(draft as DraftState, pointer))
        : undefined
      if (id !== undefined && mode !== 'hidden' && mode !== 'excluded') {
        items.push({ id, ...(label === undefined ? {} : { label }), message })
      } else {
        items.push({ message: label === undefined ? message : `${label}: ${message}` })
      }
    }
    if (read) {
      for (const problem of this.#problemsOf(read)) add(problem.fieldId, problem.pointer, describeProblem(env.messages, problem))
      for (const [id, list] of this.#serverProblems) {
        const pointer = draft ? fieldPointer(draft, id) : undefined
        for (const problem of list) add(id, pointer, describeProblem(env.messages, problem))
      }
    }
    for (const problem of this.#extraProblems) add(undefined, problem.pointer, describeProblem(env.messages, problem))
    if (supplied) {
      items.push({
        message: this.t('forms.supplied', 'Some of these values are supplied by the application and cannot be changed here.')
      })
    }
    if (this.#blockedShown) {
      items.push({
        message: this.t(
          'forms.blocked',
          'Some existing values cannot be edited here, so this form cannot be submitted.'
        )
      })
    }
    if (this.#state === 'raw' && this.#showErrors && !this.#rawSet) {
      items.push({ message: this.t('forms.rawEmpty', 'Complete the form before continuing.') })
    }
    if (items.length === 0) return nothing
    return html`<div class="summary" id="summary" role="alert" tabindex="-1" aria-labelledby="${this.#prefix}-summary-title">
      <h3 id="${this.#prefix}-summary-title">
        ${this.t('forms.summary', 'Check these values before continuing')}
      </h3>
      <ul>
        ${items.map(
          item => html`<li>
            ${item.id === undefined
              ? item.message
              : html`<a href="#${this.#prefix}-${item.id}" @click=${(event: Event) => this.#goTo(event, item.id as number)}
                  >${item.label === undefined ? '' : `${item.label}: `}${item.message}</a
                >`}
          </li>`
        )}
      </ul>
    </div>`
  }

  #rowNumber(draft: DraftState, pointer: string): number | undefined {
    const last = pointer.split('/').pop()
    if (last !== undefined && /^\d+$/.test(last) && findField(draft, pointer)?.key === undefined) return Number(last) + 1
    return undefined
  }

  #goTo(event: Event, id: number): void {
    event.preventDefault()
    if (this.#widgets.focus(id)) return
    const target = this.renderRoot.querySelector<HTMLElement>(`[data-field="${id}"]`)
    const control = target?.matches('input,select,textarea,button')
      ? target
      : target?.querySelector<HTMLElement>('input:not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled])')
    ;(control ?? target)?.focus()
  }

  #object(
    env: FormEnv,
    field: DraftField,
    pointer: string,
    read: DraftRead,
    problems: readonly DraftProblem[],
    root: boolean
  ): TemplateResult {
    const children = (field.children ?? [])
      .map(child => ({ key: child.key as string, field: child }))
      .filter(child => shown(env, appendPointer(pointer, child.key)))
    const blocks = arrangeProperties(env, children, child => appendPointer(pointer, child.key))
    return html`${blocks.map(
      block => html`<fieldset class="plain">
        ${block.group === undefined ? nothing : html`<legend>${block.group}</legend>`}
        ${block.entries.map(entry => this.#field(env, entry.item.field, entry.pointer, read, problems, root ? 0 : 1))}
      </fieldset>`
    )}`
  }

  #field(
    env: FormEnv,
    field: DraftField,
    pointer: string,
    read: DraftRead,
    problems: readonly DraftProblem[],
    depth: number,
    rowNumber?: number
  ): TemplateResult | typeof nothing {
    if (!shown(env, pointer)) return nothing
    const editable = modeAt(env.modes, pointer) === 'editable'
    const node = field.node
    const base = `${this.#prefix}-${field.id}`
    const label = fieldLabel(env, pointer, field.key, node, rowNumber)
    const messages = this.#messagesFor(env, field, problems)
    const invalid = messages.length > 0
    const description = fieldDescription(env, pointer, node)
    const hint = lookupHint(env.hints, pointer)
    const help = this.#help(env, node, hint?.members.unit)
    const modeId = `${base}-mode`
    const options = this.#modeOptions(field)
    const mode = writable(env.modes, pointer) && options.length > 1 ? this.#modeSelect(env, field, label, modeId, options) : nothing
    const errors = html`<div class="field-error" id="${base}-err" ?hidden=${!invalid}>
      ${messages.map(message => html`<p>${message}</p>`)}
    </div>`
    const descriptionBlock = html`<p class="help" id="${base}-desc" ?hidden=${description === undefined && help === undefined}>
      ${[description, help].filter(part => part !== undefined).join(' ')}
    </p>`

    if (node.kind === 'object') {
      return html`<fieldset class="group" data-field=${field.id} data-invalid=${invalid ? 'true' : 'false'} id=${base}>
        <legend>${label}${this.#mark(field)}</legend>
        ${descriptionBlock} ${mode}
        ${field.mode === 'value'
          ? this.#object(env, field, pointer, read, problems, false)
          : editable
            ? nothing
            : html`<p class="muted">${this.#modeName(env, field.mode)}</p>`}
        ${errors}
      </fieldset>`
    }
    if (node.kind === 'array') {
      return this.#array(env, field, pointer, read, problems, label, base, mode, descriptionBlock, errors, invalid, editable)
    }
    const widget = pickWidget(env, pointer, node)
    const useWidget = widget !== undefined && !this.#widgets.failed(field.id) && field.mode === 'value'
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
          disabled: this.disabled || !editable,
          messages,
          ids: { input: controlId, description: `${base}-desc`, error: `${base}-err` },
          root: read.value
        })
        if (state) {
          this.#widgets.request(field.id, {
            widget: widget.widget,
            state,
            emit: (value, invalidEntry) => this.#widgetEmit(field, value, invalidEntry)
          })
          control = html`<div class="widget" data-vq-widget=${field.id}></div>`
        }
      }
      if (control === nothing) {
        control = editable
          ? this.#scalarControl(env, field, pointer, controlId, base, invalid)
          : this.#readonlyControl(env, field, pointer, controlId, base, invalid)
      }
    } else if (!editable) {
      control = this.#readonlyControl(env, field, pointer, controlId, base, invalid)
    }
    return html`<div class="field" data-field=${field.id} data-invalid=${invalid ? 'true' : 'false'} id=${base}>
      <label for=${controlId}>${label}${this.#mark(field)}</label>
      ${descriptionBlock}
      <div class="control">${mode} ${control}</div>
      ${errors}
    </div>`
  }

  #mark(field: DraftField): TemplateResult | typeof nothing {
    return field.required ? html`<span class="required-mark" aria-hidden="true">*</span>` : nothing
  }

  #help(env: FormEnv, node: DraftField['node'], unit: unknown): string | undefined {
    const parts: string[] = []
    if (node.kind === 'number' || node.kind === 'integer') {
      const min = node.minimum ?? node.exclusiveMinimum
      const max = node.maximum ?? node.exclusiveMaximum
      if (min !== undefined && max !== undefined) {
        parts.push(env.t('forms.help.range', 'Allowed range: {min} to {max}.', { min: env.format(min), max: env.format(max) }))
      } else if (min !== undefined) {
        parts.push(env.t('forms.help.min', 'Minimum: {min}.', { min: env.format(min) }))
      } else if (max !== undefined) {
        parts.push(env.t('forms.help.max', 'Maximum: {max}.', { max: env.format(max) }))
      }
    } else if (node.kind === 'string') {
      if (node.format === 'date-time') {
        parts.push(env.t('forms.help.dateTime', 'Use year-month-day, T, then time with a zone, for example 2026-12-31T09:30:00Z.'))
      } else if (node.maxLength !== undefined) {
        parts.push(env.t('forms.help.maxLength', 'Up to {max} characters.', { max: node.maxLength }))
      }
    }
    if (typeof unit === 'string' && unit.length > 0) parts.push(unit)
    return parts.length > 0 ? parts.join(' ') : undefined
  }

  #modeOptions(field: DraftField): Mode[] {
    const out: Mode[] = []
    if (!field.required) out.push('absent')
    if (field.node.kind !== 'unsupported' && field.node.nullable) out.push('null')
    out.push('value')
    return out
  }

  #modeName(env: FormEnv, mode: Mode): string {
    switch (mode) {
      case 'absent':
        return env.t('forms.mode.absent', 'Not provided')
      case 'null':
        return env.t('forms.mode.null', 'No value (null)')
      default:
        return env.t('forms.mode.value', 'Enter a value')
    }
  }

  #modeSelect(env: FormEnv, field: DraftField, label: string, id: string, options: Mode[]): TemplateResult {
    const names: Record<Mode, string> = {
      absent: this.#modeName(env, 'absent'),
      null: this.#modeName(env, 'null'),
      value: this.#modeName(env, 'value')
    }
    return html`<select
      class="mode"
      id=${id}
      aria-label=${env.t('forms.mode.label', '{label}: how to provide this value', { label })}
      ?disabled=${this.disabled}
      @change=${(event: Event) => this.#setMode(field, (event.target as HTMLSelectElement).value as Mode)}
    >
      ${options.map(mode => html`<option value=${mode} ?selected=${field.mode === mode}>${names[mode]}</option>`)}
    </select>`
  }

  #scalarControl(
    env: FormEnv,
    field: DraftField,
    pointer: string,
    id: string,
    base: string,
    invalid: boolean
  ): TemplateResult {
    const node = field.node
    const common = {
      describedby: `${base}-desc ${base}-err`,
      invalid: invalid ? 'true' : 'false'
    }
    if (node.kind === 'unsupported') return html`<span class="muted">${this.t('forms.error.unsupported', 'This value cannot be edited here.')}</span>`
    if (field.locked) {
      return html`<span class="muted" id=${id} tabindex="0"
        >${this.t('forms.locked', 'This existing value cannot be edited exactly here.')}</span
      >`
    }
    if ('enumValues' in node && node.enumValues) {
      const values = node.enumValues
      return html`<select
        id=${id}
        aria-describedby=${common.describedby}
        aria-invalid=${common.invalid}
        aria-required=${field.required ? 'true' : 'false'}
        ?disabled=${this.disabled}
        @change=${(event: Event) => this.#setText(field, (event.target as HTMLSelectElement).value)}
      >
        <option value="" ?selected=${field.text === ''}>${this.t('forms.choose', 'Choose a value')}</option>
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
        ?disabled=${this.disabled}
        @change=${(event: Event) => this.#setChecked(field, (event.target as HTMLInputElement).checked)}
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
        ?disabled=${this.disabled}
        @input=${(event: Event) => this.#setText(field, (event.target as HTMLTextAreaElement).value)}
      ></textarea>`
    }
    const type = node.kind === 'string' && node.format === 'date' ? 'date' : 'text'
    const placeholder =
      hint?.placeholder ??
      (node.kind === 'string' && node.format === 'date-time'
        ? this.t('forms.placeholder.dateTime', '2026-12-31T09:30:00Z')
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
      ?disabled=${this.disabled}
      @input=${(event: Event) => this.#setText(field, (event.target as HTMLInputElement).value)}
    />`
  }

  /**
   * A value the application supplies, shown but not edited. A read-only text control keeps the value focusable
   * and announced with its label, description and errors; a disabled control would not.
   */
  #readonlyControl(
    env: FormEnv,
    field: DraftField,
    pointer: string,
    id: string,
    base: string,
    invalid: boolean
  ): TemplateResult {
    const node = field.node
    let text: string
    if (field.mode !== 'value') text = this.#modeName(env, field.mode)
    else if (node.kind === 'unsupported') text = this.t('forms.error.unsupported', 'This value cannot be edited here.')
    else if (field.locked) text = this.t('forms.locked', 'This existing value cannot be edited exactly here.')
    else if ('enumValues' in node && node.enumValues) {
      const chosen = node.enumValues[Number(field.text)]
      text = field.text === '' || chosen === undefined ? '' : enumLabel(env, pointer, chosen)
    } else if (node.kind === 'boolean') text = field.checked ? env.t('forms.yes', 'Yes') : env.t('forms.no', 'No')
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

  #array(
    env: FormEnv,
    field: DraftField,
    pointer: string,
    read: DraftRead,
    problems: readonly DraftProblem[],
    label: string,
    base: string,
    mode: TemplateResult | typeof nothing,
    description: TemplateResult,
    errors: TemplateResult,
    invalid: boolean,
    editable: boolean
  ): TemplateResult {
    const node = field.node as ArrayNode
    const rows = field.rows ?? []
    const cap = Math.min(LIMITS.arrayItems, node.maxItems ?? LIMITS.arrayItems)
    const full = rows.length >= cap
    // Rows holding supplied values keep their place: adding, removing or moving one would change them.
    const structural = writable(env.modes, pointer)
    return html`<fieldset class="group" data-field=${field.id} data-invalid=${invalid ? 'true' : 'false'} id=${base}>
      <legend>${label}${this.#mark(field)}</legend>
      ${description} ${mode}
      ${field.mode === 'value'
        ? html`<ol class="rows" aria-label=${label}>
              ${repeat(
                rows,
                row => row.id,
                (row, index) => this.#row(env, field, row, index, pointer, read, problems, label, rows.length, structural)
              )}
            </ol>
            ${rows.length === 0
              ? html`<p class="muted">${this.t('forms.noItems', 'No items yet.')}</p>`
              : nothing}
            ${structural ? this.#rowAdd(field, label, full, cap) : nothing}`
        : editable
          ? nothing
          : html`<p class="muted">${this.#modeName(env, field.mode)}</p>`}
      ${errors}
    </fieldset>`
  }

  #rowAdd(field: DraftField, label: string, full: boolean, cap: number): TemplateResult {
    return html`<div>
              <button
                type="button"
                data-add=${field.id}
                ?disabled=${this.disabled || full}
                @click=${() => this.#addRow(field)}
              >
                ${icon('plus')}
                <span>${this.t('forms.row.add', 'Add {label}', { label })}</span>
              </button>
            </div>
            ${full
              ? html`<p class="help">
                  ${this.t('forms.row.limit', 'At most {count} items can be entered here.', { count: cap })}
                </p>`
              : nothing}`
  }

  #row(
    env: FormEnv,
    array: DraftField,
    row: DraftField,
    index: number,
    pointer: string,
    read: DraftRead,
    problems: readonly DraftProblem[],
    arrayLabel: string,
    count: number,
    structural: boolean
  ): TemplateResult | typeof nothing {
    const rowPointer = appendPointer(pointer, index)
    if (!shown(env, rowPointer)) return nothing
    const number = index + 1
    const name = this.t('forms.row.name', '{label} {number}', { label: arrayLabel, number })
    return html`<li class="row-item" data-row=${row.id}>
      ${structural ? this.#rowActions(array, row, index, name, count) : nothing}
      ${row.node.kind === 'object'
        ? html`<fieldset class="group">
            <legend>${name}</legend>
            ${this.#object(env, row, rowPointer, read, problems, false)}
          </fieldset>`
        : this.#field(env, row, rowPointer, read, problems, 1, number)}
    </li>`
  }

  #rowActions(array: DraftField, row: DraftField, index: number, name: string, count: number): TemplateResult {
    return html`<div class="row-actions" role="group" aria-label=${name}>
        <button
          type="button"
          class="quiet"
          data-move="-1"
          ?disabled=${this.disabled || index === 0}
          aria-label=${this.t('forms.row.up', 'Move {name} up', { name })}
          @click=${() => this.#moveRow(array, row, -1)}
        >
          ${icon('chevron-up')}
        </button>
        <button
          type="button"
          class="quiet"
          data-move="1"
          ?disabled=${this.disabled || index === count - 1}
          aria-label=${this.t('forms.row.down', 'Move {name} down', { name })}
          @click=${() => this.#moveRow(array, row, 1)}
        >
          ${icon('chevron-down')}
        </button>
        <button
          type="button"
          class="quiet"
          ?disabled=${this.disabled}
          aria-label=${this.t('forms.row.remove', 'Remove {name}', { name })}
          @click=${() => this.#removeRow(array, row)}
        >
          ${icon('trash-2')}
        </button>
      </div>`
  }
}

/** Whether a field is rendered at all: hidden and excluded values are supplied by the application. */
function shown(env: FormEnv, pointer: string): boolean {
  const mode = modeAt(env.modes, pointer)
  return mode === 'editable' || mode === 'readonly'
}

function sameScope(a: readonly unknown[], b: readonly unknown[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index])
}

export interface FormBinding {
  /** Return current inputs, retaining registry and renderer identity across unchanged reads. */
  input(): FormInput
  rendererFailureDetail?(): unknown
}

export interface FormDefinition<Extra extends object> {
  /** Additional property-only inputs. These never become HTML attributes. */
  readonly properties: readonly (keyof Extra & string)[]
  /** Called once per instance. Read current property values inside input(), not during construction. */
  bind(host: Readonly<FormElement & Partial<Extra>>): FormBinding
  message?(key: string, english: string): { key: string; english: string }
}

// Renderer state initialized on instances is invisible to prototype checks.
const rendererState = new Set(['renderOptions', 'renderRoot', 'isUpdatePending', 'hasUpdated'])

/** Build one element constructor for a host-defined tag. Registration belongs to the host. */
export function createFormElement<Extra extends object>(
  definition: FormDefinition<Extra>
): new () => FormElement & Partial<Extra> {
  const keys = new Set<string>()
  for (const key of definition.properties) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) || keys.has(key) || key in FormView.prototype ||
        rendererState.has(key) || Object.hasOwn(FormView.properties, key)) {
      throw new TypeError('Invalid form property: ' + key)
    }
    keys.add(key)
  }
  class BoundForm extends FormView {
    static override properties: PropertyDeclarations = Object.fromEntries(
      Array.from(keys, key => [key, { attribute: false }])
    )

    // These accessors are installed by the element's reactive property declarations.
    readonly #binding = definition.bind(this as this & Extra)

    protected override input(): FormInput {
      return this.#binding.input()
    }

    protected override t(key: string, english: string, args?: Record<string, string | number>): string {
      const message = definition.message?.(key, english)
      return super.t(message?.key ?? key, message?.english ?? english, args)
    }

    protected override rendererFailureDetail(): unknown {
      return this.#binding.rendererFailureDetail?.() ?? {}
    }
  }
  return BoundForm as typeof BoundForm & (new () => BoundForm & Partial<Extra>)
}

/** Registers `<vertique-form>`. Importing this module registers nothing. */
export function registerForm(): void {
  defineElement('vertique-form', FormView)
}

declare global {
  interface HTMLElementTagNameMap {
    'vertique-form': FormElement
  }
}
