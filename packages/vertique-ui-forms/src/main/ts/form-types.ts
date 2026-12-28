// The contracts a host or an application widget sees: field state, field widgets and their registry, and the
// application form renderer. No DOM types leak into the data contract; widget and renderer mount functions
// receive a container element supplied by the form.

import type { LocaleContext } from '@vertique/ui-core'

export type WidgetFieldType = 'string' | 'number' | 'integer' | 'boolean'

export interface FieldState {
  /** JSON Pointer of the field in the submitted or displayed document. */
  readonly pointer: string
  readonly label: string
  readonly description?: string
  readonly type: WidgetFieldType
  readonly format?: string
  readonly required: boolean
  readonly nullable: boolean
  readonly display: boolean
  /** The current canonical JSON value. Undefined when the value is absent. */
  readonly value: unknown
  readonly disabled: boolean
  readonly invalid: boolean
  /** Localized problem messages for this field. */
  readonly messages: readonly string[]
  /** Scalar hint members for this path. Hints never change validation. */
  readonly hint: Readonly<Record<string, string | number | boolean>>
  /** Values at the paths named by hint members ending in `Path`, keyed by that member name. */
  readonly dependencies: Readonly<Record<string, unknown>>
  readonly locale: LocaleContext
  /** Identifiers inside the same shadow scope as the container, for label and error association. */
  readonly ids: { readonly input: string; readonly description: string; readonly error: string }
}

export interface FieldWidgetHandle {
  update(state: FieldState): void
  dispose(): void
  focus?(): void
}

export interface FieldWidget {
  /** Field types the widget can handle. A hint on an incompatible field is ignored. */
  readonly types: readonly WidgetFieldType[]
  /**
   * Mounts the control in `container`. In display mode `emit` is not used.
   * `emit(value)` reports a new canonical value; `emit(undefined)` clears an optional field and
   * `emit(null)` sets an explicit null. `emit(undefined, true)` reports text the widget cannot turn into
   * a value; the field then blocks submission until the widget emits a valid value. The form
   * validates everything that is emitted.
   */
  mount(
    container: HTMLElement,
    state: FieldState,
    emit: (value: unknown, invalid?: boolean) => void
  ): FieldWidgetHandle
}

export interface FieldRegistry {
  /** Registers a widget under the name hints use. Returns an unregister function. Duplicate names throw. */
  register(name: string, widget: FieldWidget): () => void
  get(name: string): FieldWidget | undefined
}

export function createFieldRegistry(): FieldRegistry {
  const widgets = new Map<string, FieldWidget>()
  return {
    register(name, widget) {
      if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(name)) throw new Error('Invalid widget name')
      if (widgets.has(name)) throw new Error(`A widget named ${name} is already registered`)
      widgets.set(name, widget)
      return () => {
        if (widgets.get(name) === widget) widgets.delete(name)
      }
    },
    get(name) {
      return widgets.get(name)
    }
  }
}

// ---- Application form renderer ---------------------------------------------------------------------

export interface FormProblemView {
  readonly pointer: string
  readonly message: string
}

export interface FormRendererContext {
  readonly locale: LocaleContext
  /** A copy of the current draft value. Undefined for a field that is absent. */
  readonly draft: unknown
  readonly problems: readonly FormProblemView[]
  readonly disabled: boolean
  /**
   * Sets the value at a declared field path (or the whole value with an empty pointer when the schema
   * is not generically supported). Returns false and changes nothing for an undeclared path or an
   * invalid value shape.
   */
  update(pointer: string, value: unknown): boolean
}

export interface FormRendererHandle {
  /** Receives a fresh context after every draft or problem change. */
  render(context: FormRendererContext): void
  focus?(pointer?: string): void
  /** Optional extra check run by validate(); return false to block submission. */
  validate?(): boolean
  dispose(): void
}

/** A trusted application renderer that takes over the body of a form. */
export interface FormRenderer {
  mount(container: HTMLElement, context: FormRendererContext): FormRendererHandle
}

/** Resolves a business label for a field (`value` absent) or one enumeration value. */
export type LabelResolver = (
  query: {
    /** JSON Pointer of the field, with `*` in place of array indexes. */
    readonly pointer: string
    /** Set for an enumeration value; the exact value that is submitted. */
    readonly value?: string | number | boolean
  },
  locale: LocaleContext
) => string | undefined
