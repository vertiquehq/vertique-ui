// Pure validation of a candidate JSON value against a compiled schema tree.
// Produces typed problems (never prose) that use the same vocabulary as the server's structured
// validation entries, so one message table translates both.

import type { SchemaNode } from './schema-compile.js'
import { appendPointer, deepEqual, hasOwn, isPlainObject } from './schema-values.js'

export interface ValueProblem {
  /** JSON Pointer into the validated value. */
  readonly pointer: string
  /** `required`, `type`, `minimum`, `maximum`, `minLength`, `maxLength`, `minItems`, `maxItems`, `uniqueItems`, `pattern`, `format`, `enum` or `unsupported`. */
  readonly type: string
  readonly args?: Readonly<Record<string, unknown>>
}

/** Name of a node's JSON type, used as the expected type in a `type` problem. */
export function expectedType(node: SchemaNode): string {
  return node.kind === 'unsupported' ? 'unknown' : node.kind
}

export function codePointLength(text: string): number {
  let count = 0
  for (const _ of text) count++
  return count
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:[Zz]|([+-])(\d{2}):(\d{2}))$/
export const DECIMAL = /^-?[0-9]+(?:\.[0-9]+)?$/

function validDay(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day <= days[month - 1]
}

export function isDate(text: string): boolean {
  const match = DATE.exec(text)
  return match !== null && validDay(Number(match[1]), Number(match[2]), Number(match[3]))
}

/** RFC 3339 date-time with a mandatory zone, so the wire value is never ambiguous. */
export function isDateTime(text: string): boolean {
  const match = DATE_TIME.exec(text)
  if (!match) return false
  if (!validDay(Number(match[1]), Number(match[2]), Number(match[3]))) return false
  if (Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6]) > 60) return false
  if (match[7] !== undefined && (Number(match[8]) > 23 || Number(match[9]) > 59)) return false
  return true
}

/** True when a string satisfies a known format. Unknown formats are annotations and always pass. */
export function matchesFormat(format: string | undefined, text: string): boolean {
  switch (format) {
    case 'date':
      return isDate(text)
    case 'date-time':
      return isDateTime(text)
    case 'decimal':
      return DECIMAL.test(text)
    default:
      return true
  }
}

export function validateValue(node: SchemaNode, value: unknown, pointer = ''): ValueProblem[] {
  const out: ValueProblem[] = []
  check(node, value, pointer, out, 0)
  return out
}

function typeProblem(node: SchemaNode, pointer: string, out: ValueProblem[]): void {
  out.push({ pointer, type: 'type', args: { expected: expectedType(node) } })
}

function check(node: SchemaNode, value: unknown, pointer: string, out: ValueProblem[], depth: number): void {
  if (depth > 16) {
    out.push({ pointer, type: 'unsupported' })
    return
  }
  if (node.kind === 'unsupported') {
    out.push({ pointer, type: 'unsupported' })
    return
  }
  if (value === null) {
    if (!node.nullable) typeProblem(node, pointer, out)
    return
  }
  switch (node.kind) {
    case 'string': {
      if (typeof value !== 'string') return typeProblem(node, pointer, out)
      const length = codePointLength(value)
      if (node.minLength !== undefined && length < node.minLength) {
        out.push({ pointer, type: 'minLength', args: { value: node.minLength } })
      }
      if (node.maxLength !== undefined && length > node.maxLength) {
        out.push({ pointer, type: 'maxLength', args: { value: node.maxLength } })
      }
      if (node.enumValues && !node.enumValues.includes(value)) out.push({ pointer, type: 'enum' })
      else if (!matchesFormat(node.format, value)) out.push({ pointer, type: 'format', args: { format: node.format } })
      // `pattern` is deliberately not evaluated here: schema text is untrusted and the server is authoritative.
      return
    }
    case 'number':
    case 'integer': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return typeProblem(node, pointer, out)
      if (node.kind === 'integer' && !Number.isSafeInteger(value)) return typeProblem(node, pointer, out)
      if (node.enumValues && !node.enumValues.includes(value)) out.push({ pointer, type: 'enum' })
      if (node.minimum !== undefined && value < node.minimum) {
        out.push({ pointer, type: 'minimum', args: { value: node.minimum, inclusive: true } })
      }
      if (node.exclusiveMinimum !== undefined && value <= node.exclusiveMinimum) {
        out.push({ pointer, type: 'minimum', args: { value: node.exclusiveMinimum, inclusive: false } })
      }
      if (node.maximum !== undefined && value > node.maximum) {
        out.push({ pointer, type: 'maximum', args: { value: node.maximum, inclusive: true } })
      }
      if (node.exclusiveMaximum !== undefined && value >= node.exclusiveMaximum) {
        out.push({ pointer, type: 'maximum', args: { value: node.exclusiveMaximum, inclusive: false } })
      }
      return
    }
    case 'boolean': {
      if (typeof value !== 'boolean') return typeProblem(node, pointer, out)
      if (node.enumValues && !node.enumValues.includes(value)) out.push({ pointer, type: 'enum' })
      return
    }
    case 'object': {
      if (!isPlainObject(value)) return typeProblem(node, pointer, out)
      for (const property of node.properties) {
        const child = appendPointer(pointer, property.key)
        if (!hasOwn(value, property.key) || value[property.key] === undefined) {
          if (property.required) out.push({ pointer: child, type: 'required' })
          continue
        }
        check(property.node, value[property.key], child, out, depth + 1)
      }
      return
    }
    case 'array': {
      if (!Array.isArray(value)) return typeProblem(node, pointer, out)
      if (node.minItems !== undefined && value.length < node.minItems) {
        out.push({ pointer, type: 'minItems', args: { value: node.minItems } })
      }
      if (node.maxItems !== undefined && value.length > node.maxItems) {
        out.push({ pointer, type: 'maxItems', args: { value: node.maxItems } })
      }
      value.forEach((item, index) => check(node.item, item, appendPointer(pointer, index), out, depth + 1))
      if (node.uniqueItems && value.length <= 200) {
        outer: for (let i = 0; i < value.length; i++) {
          for (let j = i + 1; j < value.length; j++) {
            if (deepEqual(value[i], value[j])) {
              out.push({ pointer, type: 'uniqueItems' })
              break outer
            }
          }
        }
      }
      return
    }
  }
}
