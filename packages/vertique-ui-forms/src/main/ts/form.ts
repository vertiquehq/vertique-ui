// <vertique-form>: a generated, validated input form for a JSON Schema. The parent owns submission; this
// element only edits a draft, validates it and returns the exact value.

import { defineElement, type MessageDescriptor, type MessageValues, type UiContext } from '@vertique/ui-core'
import type { FieldIssue } from '@vertique/ui-core/transport'
import { withUiContext, confirmAction, sharedStyles } from '@vertique/ui-components'
import { LitElement, html, nothing, type PropertyDeclarations, type TemplateResult } from 'lit'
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
import { renderObject, type FieldEdits, type FieldView } from './form-fields.js'
import { isExcluded, writable, type FieldModes } from './form-modes.js'
import { describeProblem, describeReason, type MessageProblem } from './form-messages.js'
import { compileCached, createEnv, type FormEnv } from './form-model.js'
import { numberInfo, type NumberInfo } from './form-number.js'
import { RendererHost } from './form-renderer-host.js'
import { formStyles } from './form-styles.js'
import { focusField, focusFirstError, renderSummary, type SummaryView } from './form-summary.js'
import { WidgetHost } from './form-widget-host.js'
import type { FieldRegistry, FormProblemView, FormRenderer, FormRendererContext, LabelResolver } from './form-types.js'
import type { CompiledSchema, ObjectNode } from './schema-compile.js'
import { cloneJson, contentKey } from './schema-values.js'
import { formsMessages } from './messages.js'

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

/** Detail of `vertique-form-dirty`: whether the draft now differs from its starting values. */
export interface FormDirtyDetail {
  readonly dirty: boolean
}

/** Detail of `vertique-form-state`: what the form now shows. */
export interface FormStateDetail {
  readonly state: FormState
}

/** Detail of `vertique-form-discarded`: always empty. The old draft is gone. */
export type FormDiscardedDetail = Record<string, never>

/**
 * Every event `<vertique-form>` fires. All of them bubble and cross shadow boundaries. The names key the
 * map, so `addEventListener` and framework event bindings give the detail its type.
 */
export interface FormElementEventMap {
  /** Fires when `dirty` flips, with the new value. Not fired again while it stays the same. */
  'vertique-form-dirty': CustomEvent<FormDirtyDetail>
  /** Fires when the inputs change and the form rebuilds its draft, with what the form now shows. */
  'vertique-form-state': CustomEvent<FormStateDetail>
  /** Fires when a new schema, identity or prefill replaces a draft that had unsaved changes. */
  'vertique-form-discarded': CustomEvent<FormDiscardedDetail>
  /**
   * Fires when the host's renderer throws and the form falls back to its plain state. The detail is whatever
   * the form definition's `rendererFailureDetail` returns, an empty object by default.
   */
  'vertique-renderer-failed': CustomEvent<unknown>
}

/** The element as a host sees it. */
export interface FormElement extends HTMLElement {
  /** The host's context: session, locale and permissions. Without a live one the form shows nothing. */
  context?: UiContext
  /** The JSON Schema of the value. Without one the form is empty, or raw when a renderer is set. */
  schema?: unknown
  /** Prefill for the draft. A change starts a new draft unless the form definition stops watching values. */
  values?: unknown
  /** Display hints keyed by JSON Pointer. They never change validation. */
  hints?: unknown
  /** Fields the application makes `readonly`, `hidden` or `excluded`, keyed by JSON Pointer. Never from hints. */
  fieldModes?: FieldModes
  /** Named field widgets that hints can ask for. */
  fields?: FieldRegistry
  /** Application labels for fields and enumeration values. */
  labels?: LabelResolver
  /** A trusted application renderer that takes over the body of the form. */
  renderer?: FormRenderer
  /** A change starts a new draft and a fresh renderer. */
  identity?: string
  /** The form takes no input and shows nothing to edit. */
  noInput?: boolean
  /** An input is expected, so a missing schema is explained instead of leaving the form empty. */
  expected?: boolean
  /** Problems the server reported for the last submission, shown on their fields. */
  issues?: readonly FieldIssue[]
  /** Disables every control. Reflected as the `disabled` attribute. */
  disabled: boolean
  /** True while the draft differs from its starting values. Read-only: the form owns it. */
  readonly dirty: boolean
  /** Checks the draft and shows the problems. Resolves with the exact value when it is valid. */
  validate(): Promise<FormValidation>
  /** Drops the draft and starts again from the current inputs. */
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
  readonly #custom = new RendererHost(this, () => this.#rendererFailed())
  readonly #edit: FieldEdits = {
    text: (field, text) => this.#setText(field, text),
    checked: (field, checked) => this.#setChecked(field, checked),
    mode: (field, mode) => this.#setMode(field, mode),
    addRow: field => this.#addRow(field),
    removeRow: (array, row) => this.#removeRow(array, row),
    moveRow: (array, row, delta) => this.#moveRow(array, row, delta),
    widget: (field, value, invalid) => this.#widgetEmit(field, value, invalid)
  }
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
    this.#custom.sync(
      this.#renderer(),
      this.input().identity ?? '',
      this.#state === 'ready' || this.#state === 'raw',
      !!this.context?.locale,
      () => this.#rendererContext()
    )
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
      const handle = this.#custom.handle
      focusFirstError(
        this.renderRoot,
        this.#widgets,
        handle?.focus
          ? () => {
              handle.focus?.()
              return true
            }
          : undefined
      )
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
    this.#custom.dispose()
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
    this.#custom.clearFailure()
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
    if (wasDirty) this.#fire('vertique-form-discarded', {})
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

  /** Fires an event of the public event map. The name decides the detail type. */
  #fire<K extends keyof FormElementEventMap>(name: K, detail: FormElementEventMap[K]['detail']): void {
    this.emit(name, detail)
  }

  #announceState(): void {
    this.#fire('vertique-form-state', { state: this.#state })
  }

  #announceDirty(): void {
    const dirty = this.dirty
    if (dirty !== this.#lastDirty) {
      this.#lastDirty = dirty
      this.#fire('vertique-form-dirty', { dirty })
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
        const handle = this.#custom.handle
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
        const handle = this.#custom.handle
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
    this.#custom.dispose()
    this.#custom.clearFailure()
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
      title: this.formatMessage(formsMessages.discardTitle),
      description: this.formatMessage(formsMessages.discardDescription),
      confirm: this.formatMessage(formsMessages.discardConfirm),
      cancel: this.formatMessage(formsMessages.discardCancel),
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
    if (field.text === text && !field.widgetInvalid) return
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

  #rendererFailed(): void {
    this.#fire('vertique-renderer-failed', this.rendererFailureDetail())
    if (this.#state === 'raw') this.#state = 'unsupported'
    this.requestUpdate()
  }

  // ---- problems ---------------------------------------------------------------------------------

  #env(): FormEnv {
    const input = this.input()
    return createEnv((descriptor, values) => this.formatMessage(descriptor, values), this.context, {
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

  // ---- rendering --------------------------------------------------------------------------------

  protected override render(): TemplateResult | typeof nothing {
    if (!this.#live()) return nothing
    const env = this.#env()
    switch (this.#state) {
      case 'empty':
        return nothing
      case 'void':
        return html`<p class="muted">${this.formatMessage(formsMessages.noInput)}</p>`
      case 'unknown':
        return html`<div class="notice" id="notice" role="status" tabindex="-1">
          ${this.formatMessage(formsMessages.unknown)}
        </div>`
      case 'unsupported':
        return this.#unsupported(env)
      case 'raw':
        return html`<div class="form">${renderSummary(this.#summaryView(env, undefined))}<slot name="renderer"></slot></div>`
      default:
        return this.#ready(env)
    }
  }

  #unsupported(env: FormEnv): TemplateResult {
    const reasons = (this.#compiled?.problems ?? []).slice(0, 5)
    const unique = [...new Set(reasons.map(problem => describeReason(env.formatMessage, problem.reason)))]
    return html`<div class="notice" id="notice" role="status" tabindex="-1">
      <p>
        ${this.formatMessage(formsMessages.unsupported)}
      </p>
      ${unique.length > 0 ? html`<ul class="reasons">${unique.map(text => html`<li>${text}</li>`)}</ul>` : nothing}
    </div>`
  }

  #ready(env: FormEnv): TemplateResult {
    const draft = this.#draft as DraftState
    this.#widgets.begin()
    const read = this.#read(draft, env)
    const problems = this.#problemsOf(read)
    const slotted = this.#custom.mounted || (this.#renderer() !== undefined && !this.#custom.failedFor(this.input().identity ?? ''))
    const view: FieldView = {
      env,
      read,
      problems,
      prefix: this.#prefix,
      disabled: this.disabled,
      widgets: this.#widgets,
      serverProblems: this.#serverProblems,
      edit: this.#edit
    }
    return html`<div class="form" part="form">
      ${renderSummary(this.#summaryView(env, read), !slotted)}
      ${slotted
        ? html`<slot name="renderer"></slot>`
        : renderObject(view, draft.root, '', true)}
    </div>`
  }

  #summaryView(env: FormEnv, read: DraftRead | undefined): SummaryView {
    return {
      env,
      prefix: this.#prefix,
      draft: this.#draft,
      read,
      problems: read ? this.#problemsOf(read) : [],
      serverProblems: this.#serverProblems,
      extraProblems: this.#extraProblems,
      blocked: this.#blockedShown,
      rawEmpty: this.#state === 'raw' && this.#showErrors && !this.#rawSet,
      goTo: (event, id) => this.#goTo(event, id)
    }
  }

  #goTo(event: Event, id: number): void {
    event.preventDefault()
    focusField(this.renderRoot, this.#widgets, id)
  }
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
  /**
   * Replaces one built-in message of this form, for example to reword a summary heading. Return the descriptor to use,
   * or nothing to keep the built-in one. A descriptor with the same id still takes a translation from the catalogues.
   */
  message?(descriptor: MessageDescriptor): MessageDescriptor | undefined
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

    protected override formatMessage(descriptor: MessageDescriptor, values?: MessageValues): string {
      return super.formatMessage(definition.message?.(descriptor) ?? descriptor, values)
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
  interface HTMLElementEventMap extends FormElementEventMap {}
}
