// The editable draft behind a generated form. It keeps what the user typed separate from the canonical
// value, keeps absent, null and empty distinct, and gives every array row an identity that survives
// reordering. Reading the draft produces the exact JSON payload plus typed problems; it never emits
// hints, omitted optionals or values outside the declared schema.

import {
  canonicalToText,
  parseEntry,
  plainDecimal,
  toNumber,
  type NumberInfo
} from './form-number.js'
import type { ArrayNode, ObjectNode, Primitive, SchemaNode } from './schema-compile.js'
import { validateValue, type ValueProblem } from './schema-validate.js'
import {
  LIMITS,
  appendPointer,
  hasOwn,
  isPlainObject,
  parsePointer,
  setOwn,
  type JsonObject
} from './schema-values.js'

export type Mode = 'absent' | 'null' | 'value'

export interface DraftField {
  /** Stable identity for the life of the draft. Used for keyed rendering and error mapping. */
  readonly id: number
  readonly node: SchemaNode
  /** Property key, undefined for the root and for array rows. */
  readonly key: string | undefined
  readonly required: boolean
  mode: Mode
  /** What the user typed for text and number entry. For an enumeration, the index of the chosen value. */
  text: string
  checked: boolean
  /** Number entry conventions captured when the text was entered. A later language change never reinterprets it. */
  info: NumberInfo
  /** A seeded value that cannot be edited safely, such as a number beyond the safe range. Blocks submission. */
  locked?: 'unsafe' | 'type'
  /** A widget reported text it cannot turn into a value. Blocks submission until a valid value arrives. */
  widgetInvalid?: boolean
  children?: DraftField[]
  rows?: DraftField[]
}

export interface DraftState {
  readonly root: DraftField
  nextId: number
  /** Pointers whose existing value was cut or could not be represented. Submission stays blocked. */
  readonly blocked: string[]
  initialSignature: string
}

export interface DraftProblem extends ValueProblem {
  /** Field the problem belongs to, when the pointer maps to one. */
  readonly fieldId?: number
}

export interface DraftRead {
  /** The payload. Undefined when the root itself is absent or unreadable. */
  readonly value: unknown
  readonly problems: readonly DraftProblem[]
  /** Pointer to field id for every present field of this read. */
  readonly fieldAt: ReadonlyMap<string, number>
  /** Pointers that exist only so the field can show them. Submitting is refused while this is set. */
  readonly blocked: boolean
}

function newField(
  state: { nextId: number },
  node: SchemaNode,
  key: string | undefined,
  required: boolean,
  info: NumberInfo
): DraftField {
  return { id: state.nextId++, node, key, required, mode: required ? 'value' : 'absent', text: '', checked: false, info }
}

export function createDraft(root: ObjectNode, values: unknown, info: NumberInfo): DraftState {
  const counter = { nextId: 1 }
  const blocked: string[] = []
  const field = newField(counter, root, undefined, true, info)
  seed(counter, field, values, '', blocked, info, 0)
  const state: DraftState = { root: field, nextId: counter.nextId, blocked, initialSignature: '' }
  state.initialSignature = signature(field)
  return state
}

function seed(
  counter: { nextId: number },
  field: DraftField,
  value: unknown,
  pointer: string,
  blocked: string[],
  info: NumberInfo,
  depth: number
): void {
  const node = field.node
  if (value === undefined && node.kind !== 'unsupported' && node.meta.hasDefault) {
    value = node.meta.default
  }
  if (value === undefined) {
    field.mode = field.required ? 'value' : 'absent'
  } else if (value === null) {
    if (node.nullable) field.mode = 'null'
    else field.mode = field.required ? 'value' : 'absent'
    if (!node.nullable) value = undefined
  } else {
    field.mode = 'value'
  }
  if (depth > LIMITS.depth + 1) return

  switch (node.kind) {
    case 'object': {
      const source = isPlainObject(value) ? value : undefined
      if (value !== undefined && value !== null && !source) {
        field.locked = 'type'
      }
      field.children = node.properties.map(property => {
        const child = newField(counter, property.node, property.key, property.required, info)
        const childPointer = appendPointer(pointer, property.key)
        const childValue = source && hasOwn(source, property.key) ? source[property.key] : undefined
        seed(counter, child, childValue, childPointer, blocked, info, depth + 1)
        return child
      })
      return
    }
    case 'array': {
      field.rows = []
      if (value === undefined || value === null) return
      if (!Array.isArray(value)) {
        field.locked = 'type'
        return
      }
      value.forEach((element, index) => {
        if (index >= LIMITS.arrayItems) {
          if (index === LIMITS.arrayItems) blocked.push(pointer)
          return
        }
        const row = newField(counter, node.item, undefined, true, info)
        seed(counter, row, element, appendPointer(pointer, index), blocked, info, depth + 1)
        ;(field.rows as DraftField[]).push(row)
      })
      return
    }
    case 'string': {
      if (typeof value === 'string') {
        field.text = node.enumValues ? enumIndex(node.enumValues, value) : node.format === 'decimal' ? canonicalToText(value, info) : value
      } else if (value !== undefined && value !== null) {
        field.locked = 'type'
      }
      return
    }
    case 'number':
    case 'integer': {
      if (typeof value === 'number' && Number.isFinite(value)) {
        field.text = node.enumValues ? enumIndex(node.enumValues, value) : canonicalToText(plainDecimal(value), info)
      } else if (typeof value === 'string' && /^-?\d+$/.test(value)) {
        // An integer outside the safe range arrives as a decimal string and cannot be edited exactly.
        field.locked = 'unsafe'
      } else if (value !== undefined && value !== null) {
        field.locked = 'type'
      }
      return
    }
    case 'boolean': {
      if (typeof value === 'boolean') {
        field.checked = value
        if (node.enumValues) field.text = enumIndex(node.enumValues, value)
      } else if (value !== undefined && value !== null) {
        field.locked = 'type'
      }
      return
    }
    default:
      return
  }
}

function enumIndex(values: readonly Primitive[], value: Primitive): string {
  const index = values.indexOf(value)
  return index < 0 ? '' : String(index)
}

// ---- Reading --------------------------------------------------------------------------------------

interface ReadContext {
  problems: DraftProblem[]
  fieldAt: Map<string, number>
  failed: Set<string>
  skip: (pointer: string) => boolean
}

function read(field: DraftField, pointer: string, out: ReadContext): { present: boolean; value?: unknown } {
  // An excluded field is left out entirely: no value, no problem. The host adds it before sending.
  if (pointer !== '' && out.skip(pointer)) return { present: false }
  if (field.mode === 'absent') {
    if (field.required) out.problems.push({ pointer, type: 'required', fieldId: field.id })
    return { present: false }
  }
  out.fieldAt.set(pointer, field.id)
  if (field.mode === 'null') return { present: true, value: null }
  const node = field.node
  if (field.widgetInvalid) {
    const format = node.kind === 'string' ? node.format : undefined
    out.problems.push(format === 'date' || format === 'date-time'
      ? { pointer, type: 'format', args: { format }, fieldId: field.id }
      : { pointer, type: 'notANumber', fieldId: field.id })
    out.failed.add(pointer)
    return { present: false }
  }
  switch (node.kind) {
    case 'object': {
      const result: JsonObject = {}
      for (const child of field.children ?? []) {
        const key = child.key as string
        const childPointer = appendPointer(pointer, key)
        const item = read(child, childPointer, out)
        if (item.present) setOwn(result, key, item.value)
      }
      return { present: true, value: result }
    }
    case 'array': {
      const result: unknown[] = []
      ;(field.rows ?? []).forEach((row, index) => {
        const item = read(row, appendPointer(pointer, index), out)
        if (item.present) result.push(item.value)
      })
      return { present: true, value: result }
    }
    case 'string': {
      if (node.enumValues) {
        const chosen = node.enumValues[Number(field.text)]
        if (field.text === '' || chosen === undefined) {
          out.problems.push({ pointer, type: 'required', fieldId: field.id })
          out.failed.add(pointer)
          return { present: false }
        }
        return { present: true, value: chosen }
      }
      if (node.format === 'decimal') return readDecimalString(field, pointer, out)
      return { present: true, value: field.text }
    }
    case 'number':
    case 'integer': {
      if (node.enumValues) {
        const chosen = node.enumValues[Number(field.text)]
        if (field.text === '' || chosen === undefined) {
          out.problems.push({ pointer, type: 'required', fieldId: field.id })
          out.failed.add(pointer)
          return { present: false }
        }
        return { present: true, value: chosen }
      }
      if (field.locked) {
        out.problems.push({ pointer, type: field.locked === 'unsafe' ? 'unsafeNumber' : 'type', fieldId: field.id })
        out.failed.add(pointer)
        return { present: false }
      }
      const entry = parseEntry(field.text, field.info)
      if (!entry.ok) {
        out.problems.push({
          pointer,
          type: entry.reason === 'empty' ? 'required' : entry.reason === 'ambiguous' ? 'ambiguousNumber' : 'notANumber',
          fieldId: field.id
        })
        out.failed.add(pointer)
        return { present: false }
      }
      const converted = toNumber(entry, node.kind === 'integer')
      if (!converted.ok) {
        out.problems.push({
          pointer,
          type: converted.reason === 'notInteger' ? 'notInteger' : 'unsafeNumber',
          fieldId: field.id
        })
        out.failed.add(pointer)
        return { present: false }
      }
      return { present: true, value: converted.value }
    }
    case 'boolean': {
      if (node.enumValues) {
        const chosen = node.enumValues[Number(field.text)]
        return chosen === undefined ? { present: true, value: field.checked } : { present: true, value: chosen }
      }
      return { present: true, value: field.checked }
    }
    default:
      out.problems.push({ pointer, type: 'unsupported', fieldId: field.id })
      out.failed.add(pointer)
      return { present: false }
  }
}

function readDecimalString(field: DraftField, pointer: string, out: ReadContext): { present: boolean; value?: unknown } {
  const entry = parseEntry(field.text, field.info)
  if (!entry.ok) {
    out.problems.push({
      pointer,
      type: entry.reason === 'empty' ? 'required' : entry.reason === 'ambiguous' ? 'ambiguousNumber' : 'notANumber',
      fieldId: field.id
    })
    out.failed.add(pointer)
    return { present: false }
  }
  return { present: true, value: entry.canonical }
}

/**
 * Builds the payload from the draft and checks it against the schema. `skip` names excluded paths: they are
 * left out of the value and their checks, including required ones, are not made.
 */
export function readDraft(state: DraftState, skip: (pointer: string) => boolean = () => false): DraftRead {
  const out: ReadContext = { problems: [], fieldAt: new Map(), failed: new Set(), skip }
  const result = read(state.root, '', out)
  const problems: DraftProblem[] = [...out.problems]
  if (result.present) {
    for (const problem of validateValue(state.root.node, result.value)) {
      if (out.failed.has(problem.pointer) || (problem.pointer !== '' && skip(problem.pointer))) continue
      if (problems.some(existing => existing.pointer === problem.pointer && existing.type === problem.type)) continue
      const fieldId = out.fieldAt.get(problem.pointer)
      problems.push(fieldId === undefined ? problem : { ...problem, fieldId })
    }
  }
  const locked = lockedFields(state.root, '').filter(field => !skip(field.pointer))
  for (const field of locked) {
    if (!problems.some(existing => existing.pointer === field.pointer)) {
      problems.push({ pointer: field.pointer, type: 'unsupported', fieldId: field.id })
    }
  }
  return {
    value: result.present ? result.value : undefined,
    problems,
    fieldAt: out.fieldAt,
    blocked: state.blocked.some(pointer => !skip(pointer)) || locked.length > 0
  }
}

function lockedFields(field: DraftField, pointer: string): Array<{ id: number; pointer: string }> {
  const found: Array<{ id: number; pointer: string }> = []
  if (field.locked && field.mode !== 'absent') found.push({ id: field.id, pointer })
  for (const child of field.children ?? []) {
    found.push(...lockedFields(child, appendPointer(pointer, child.key as string)))
  }
  ;(field.rows ?? []).forEach((row, index) => found.push(...lockedFields(row, appendPointer(pointer, index))))
  return found
}

// ---- Dirty tracking -------------------------------------------------------------------------------

export function signature(field: DraftField): string {
  const parts: unknown[] = [field.mode, field.text, field.checked, !!field.widgetInvalid]
  if (field.children) parts.push(field.children.map(signature))
  if (field.rows) parts.push(field.rows.map(signature))
  return JSON.stringify(parts)
}

export function isDirty(state: DraftState): boolean {
  return signature(state.root) !== state.initialSignature
}

// ---- Editing --------------------------------------------------------------------------------------

export function findField(state: DraftState, pointer: string): DraftField | undefined {
  const segments = parsePointer(pointer)
  if (!segments) return undefined
  let current: DraftField | undefined = state.root
  for (const segment of segments) {
    if (!current) return undefined
    if (current.node.kind === 'object') {
      current = (current.children ?? []).find(child => child.key === segment)
    } else if (current.node.kind === 'array') {
      if (!/^(0|[1-9][0-9]*)$/.test(segment)) return undefined
      current = (current.rows ?? [])[Number(segment)]
    } else {
      return undefined
    }
  }
  return current
}

export function fieldPointer(state: DraftState, id: number): string | undefined {
  const walk = (field: DraftField, pointer: string): string | undefined => {
    if (field.id === id) return pointer
    for (const child of field.children ?? []) {
      const hit = walk(child, appendPointer(pointer, child.key as string))
      if (hit !== undefined) return hit
    }
    for (const [index, row] of (field.rows ?? []).entries()) {
      const hit = walk(row, appendPointer(pointer, index))
      if (hit !== undefined) return hit
    }
    return undefined
  }
  return walk(state.root, '')
}

export function addRow(state: DraftState, field: DraftField, info: NumberInfo): DraftField | undefined {
  const node = field.node as ArrayNode
  const rows = field.rows ?? (field.rows = [])
  if (rows.length >= Math.min(LIMITS.arrayItems, node.maxItems ?? LIMITS.arrayItems)) return undefined
  const row = newField(state, node.item, undefined, true, info)
  seed(state, row, undefined, '', [], info, 0)
  rows.push(row)
  if (field.mode === 'absent') field.mode = 'value'
  return row
}

export function removeRow(field: DraftField, rowId: number): number {
  const rows = field.rows ?? []
  const index = rows.findIndex(row => row.id === rowId)
  if (index >= 0) rows.splice(index, 1)
  return index
}

export function moveRow(field: DraftField, rowId: number, delta: -1 | 1): boolean {
  const rows = field.rows ?? []
  const index = rows.findIndex(row => row.id === rowId)
  const target = index + delta
  if (index < 0 || target < 0 || target >= rows.length) return false
  const [row] = rows.splice(index, 1)
  rows.splice(target, 0, row)
  return true
}

export function setMode(field: DraftField, mode: Mode): void {
  if (mode === 'absent' && field.required) return
  if (mode === 'null' && !field.node.nullable) return
  field.mode = mode
  if (mode !== 'value') delete field.widgetInvalid
}

/** True when `value` has exactly the declared shape: right JSON types, declared keys only, bounded rows. */
export function shapeMatches(node: SchemaNode, value: unknown, depth = 0): boolean {
  if (depth > LIMITS.depth + 1) return false
  if (value === null) return node.kind !== 'unsupported' && node.nullable
  switch (node.kind) {
    case 'string':
      return typeof value === 'string'
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'integer':
      return typeof value === 'number' && Number.isSafeInteger(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'object': {
      if (!isPlainObject(value)) return false
      return Object.keys(value).every(key => {
        const property = node.properties.find(candidate => candidate.key === key)
        return property !== undefined && (value[key] === undefined || shapeMatches(property.node, value[key], depth + 1))
      })
    }
    case 'array':
      if (!Array.isArray(value) || value.length > LIMITS.arrayItems) return false
      for (let i = 0; i < value.length; i++) {
        if (!Object.hasOwn(value, i) || !shapeMatches(node.item, value[i], depth + 1)) return false
      }
      return true
    default:
      return false
  }
}

/**
 * Replaces a field's content with a canonical value from a widget or application renderer.
 * Returns false and changes nothing when the value does not have the declared shape.
 * `undefined` clears an optional field.
 */
export function applyValue(state: DraftState, field: DraftField, value: unknown, info: NumberInfo): boolean {
  if (value === undefined) {
    if (field.required) return false
    field.mode = 'absent'
    delete field.widgetInvalid
    return true
  }
  if (!shapeMatches(field.node, value)) return false
  const replacement = newField(state, field.node, field.key, field.required, info)
  seed(state, replacement, value, '', [], info, 0)
  // Keep the identity of the field being edited; take the content of the replacement.
  field.mode = replacement.mode
  field.text = replacement.text
  field.checked = replacement.checked
  field.info = replacement.info
  field.children = replacement.children
  field.rows = replacement.rows
  delete field.locked
  delete field.widgetInvalid
  return true
}
