import type { FieldIssue } from '@vertique/ui-core'
import type { FilterBinding, FilterControl, FilterController, FilterOptions, SummaryEntry } from './filter-types.js'
import { describeProblem, type MessageProblem } from './form-messages.js'
import { shapeMatches } from './form-draft.js'
import { createEnv } from './form-model.js'
import { formsMessages } from './messages.js'
import { compileSchema } from './schema-compile.js'
import { validateValue } from './schema-validate.js'
import type { JsonObject } from './schema-values.js'

interface Feedback {
  readonly owner?: string
  readonly parameter?: string
  readonly problem?: MessageProblem
}

function claim(owners: Map<string, string>, name: string, id: string): void {
  if (typeof name !== 'string' || !name || owners.has(name)) throw new TypeError('Expected one filter owner per name')
  owners.set(name, id)
}

/** The host keeps values, dispatch and focus policy. Only feedback is stored here. */
export function createFilterController(options: FilterOptions): FilterController {
  const { context } = options
  const controls = new Map<string, FilterControl>()
  const parameters = new Map<string, string>()
  const pointers = new Map<string, string>()
  for (const control of options.controls) {
    const { id } = control
    if (typeof id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(id) || controls.has(id)) throw new TypeError('Invalid or duplicate filter id')
    controls.set(id, control)
    for (const name of control.parameters) claim(parameters, name, id)
    for (const pointer of control.pointers) {
      if (!pointer.startsWith('/') || /~(?![01])/.test(pointer)) throw new TypeError('Invalid filter pointer')
      claim(pointers, pointer, id)
    }
  }

  const schema = compileSchema(options.schema)
  const env = createEnv((descriptor, values) => context.locale.formatMessage(descriptor, values), context)
  let local: Feedback[] = []
  let server: Feedback[] = []

  function requireControl(id: string): void {
    if (!controls.has(id)) throw new TypeError('Unknown filter control')
  }

  function validateAll(values: Readonly<JsonObject>): Feedback[] {
    if (!schema.writable || !schema.root) return [{}]
    try {
      if (!shapeMatches(schema.root, values)) return [{}]
      const problems = validateValue(schema.root, values)
      for (const validate of options.validators ?? []) problems.push(...validate(values))
      return problems.map(problem => ({ owner: pointers.get(problem.pointer), problem }))
    } catch { return [{}] }
  }

  function locate(issue: FieldIssue): Feedback {
    // Match only the surviving members of a decoded problem. Never copy wire arguments or prose.
    const parameter = Object.hasOwn(issue, 'parameter') ? issue.parameter : undefined
    const pointer = Object.hasOwn(issue, 'pointer') ? issue.pointer : undefined
    const location = Object.hasOwn(issue, 'location') ? issue.location : undefined
    const problem = { type: Object.hasOwn(issue, 'type') ? issue.type : undefined }
    if (parameter && parameter !== 'cursor' && pointer === undefined && (location === undefined || location === 'query')) {
      const owner = parameters.get(parameter)
      if (owner) return { owner, parameter, problem }
    }
    if (pointer && parameter === undefined && (location === undefined || location === 'body')) {
      const owner = pointers.get(pointer)
      if (owner) return { owner, problem }
    }
    return {}
  }

  function message(item: Feedback): string {
    return item.problem ? describeProblem(env.messages, item.problem) : env.formatMessage(formsMessages.filterFailure)
  }

  function bindings(id: string): FilterBinding {
    requireControl(id)
    const messages = new Set<string>()
    const issues: Array<{ parameter: string; message: string }> = []
    for (const item of [...local, ...server]) {
      if (item.owner !== id) continue
      const text = message(item)
      messages.add(text)
      const { parameter } = item
      if (parameter && !issues.some(issue => issue.parameter === parameter && issue.message === text)) {
        issues.push({ parameter, message: text })
      }
    }
    return {
      ids: { input: id + '-input', description: id + '-description', error: id + '-error' },
      invalid: messages.size > 0, messages: [...messages], issues
    }
  }

  return {
    validate(values, controlId) {
      if (controlId !== undefined) requireControl(controlId)
      const results = validateAll(values)
      if (controlId === undefined) {
        local = results
        server = []
        return results.length === 0
      }
      const scoped = results.filter(item => item.owner === controlId)
      local = [...local.filter(item => item.owner !== controlId), ...scoped]
      return scoped.length === 0
    },
    clear() {
      local = []
      server = []
    },
    applyIssues(problem) {
      if (problem.status !== 400) return
      const errors = Object.hasOwn(problem, 'errors') ? problem.errors : undefined
      server = errors?.length ? errors.map(locate) : [{}]
    },
    bindings,
    summary() {
      const result: SummaryEntry[] = []
      for (const [controlId, control] of controls) {
        for (const text of bindings(controlId).messages) {
          result.push({ controlId, message: env.formatMessage(formsMessages.filterSummary, { label: control.label, message: text }) })
        }
      }
      const unlocated = [...local, ...server].filter(item => !item.owner)
      for (const text of new Set(unlocated.map(message))) result.push({ message: text })
      return result
    },
    focusFirstInvalid() {
      for (const [id, control] of controls) {
        if (bindings(id).invalid) {
          control.focus()
          return
        }
      }
    }
  }
}
