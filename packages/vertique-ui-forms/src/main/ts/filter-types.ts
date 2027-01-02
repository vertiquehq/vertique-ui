import type { Problem, UiContext } from '@vertique/ui-core'
import type { ValueProblem } from './schema-validate.js'
import type { JsonObject } from './schema-values.js'

/** One visible control may own several query names and JSON pointers. */
export interface FilterControl {
  readonly id: string
  readonly label: string
  readonly parameters: readonly string[]
  readonly pointers: readonly string[]
  readonly focus: () => void
}

export type FilterValidator = (values: Readonly<JsonObject>) => readonly ValueProblem[]

export interface FilterOptions {
  readonly context: UiContext
  readonly schema: unknown
  readonly controls: readonly FilterControl[]
  readonly validators?: readonly FilterValidator[]
}

export interface FilterBinding {
  readonly ids: { readonly input: string; readonly description: string; readonly error: string }
  readonly invalid: boolean
  readonly messages: readonly string[]
  readonly issues: readonly { readonly parameter: string; readonly message: string }[]
}

export interface SummaryEntry {
  readonly controlId?: string
  readonly message: string
}

export interface FilterController {
  /** Omit controlId on Apply. Supply it when focus leaves a composite control. */
  validate(values: Readonly<JsonObject>, controlId?: string): boolean
  clear(): void
  applyIssues(problem: Problem): void
  bindings(controlId: string): FilterBinding
  summary(): readonly SummaryEntry[]
  focusFirstInvalid(): void
}
