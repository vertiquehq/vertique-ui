// Compiles an untrusted JSON Schema document into a small, closed tree the form can render and check.
// Supports the Draft 2020-12 subset the Vertique schema generator emits plus Draft 7 spellings of it.
// Nothing here loads a remote document, evaluates code or runs a pattern. Every limit is enforced during
// traversal. Anything outside the subset becomes an `unsupported` node and blocks generic writes.

import {
  LIMITS,
  appendPointer,
  cloneJson,
  estimateSize,
  isPlainObject,
  resolveLocalPointer
} from './schema-values.js'

export type Primitive = string | number | boolean

export type UnsupportedReason =
  | 'tooLarge'
  | 'dialect'
  | 'root'
  | 'remoteRef'
  | 'unresolvedRef'
  | 'cycle'
  | 'refHops'
  | 'union'
  | 'keyword'
  | 'type'
  | 'freeform'
  | 'depth'
  | 'conflict'
  | 'numeric'
  | 'falseSchema'
  | 'pattern'
  | 'enum'
  | 'limit'

export interface SchemaProblem {
  readonly reason: UnsupportedReason
  /** Data pointer of the field the problem belongs to. Array items use `*` for the index. */
  readonly pointer: string
  readonly keyword?: string
}

export interface NodeMeta {
  readonly title?: string
  readonly description?: string
  readonly hasDefault: boolean
  readonly default?: unknown
  readonly readOnly: boolean
  readonly deprecated: boolean
}

interface BaseNode {
  readonly nullable: boolean
  readonly meta: NodeMeta
}

export interface StringNode extends BaseNode {
  readonly kind: 'string'
  readonly minLength?: number
  readonly maxLength?: number
  /** Pattern sources for documentation only. The browser never runs them; the server enforces them. */
  readonly patterns: readonly string[]
  readonly format?: string
  readonly enumValues?: readonly Primitive[]
}

export interface NumberNode extends BaseNode {
  readonly kind: 'number' | 'integer'
  readonly minimum?: number
  readonly maximum?: number
  readonly exclusiveMinimum?: number
  readonly exclusiveMaximum?: number
  readonly enumValues?: readonly Primitive[]
}

export interface BooleanNode extends BaseNode {
  readonly kind: 'boolean'
  readonly enumValues?: readonly Primitive[]
}

export interface ObjectProperty {
  readonly key: string
  readonly required: boolean
  readonly node: SchemaNode
}

export interface ObjectNode extends BaseNode {
  readonly kind: 'object'
  readonly properties: readonly ObjectProperty[]
}

export interface ArrayNode extends BaseNode {
  readonly kind: 'array'
  readonly item: SchemaNode
  readonly minItems?: number
  readonly maxItems?: number
  readonly uniqueItems: boolean
}

export interface UnsupportedNode extends BaseNode {
  readonly kind: 'unsupported'
  readonly reason: UnsupportedReason
  readonly keyword?: string
}

export type SchemaNode = StringNode | NumberNode | BooleanNode | ObjectNode | ArrayNode | UnsupportedNode

export interface CompiledSchema {
  readonly root?: SchemaNode
  /** Reasons the schema cannot drive a generic write, in discovery order, at most {@link MAX_PROBLEMS}. */
  readonly problems: readonly SchemaProblem[]
  /** True when a limit cut the field tree. The tree is then incomplete and never writable. */
  readonly truncated: boolean
  readonly fieldCount: number
  /** An object root with nothing unsupported and nothing truncated. */
  readonly writable: boolean
}

export const MAX_PROBLEMS = 50

const DIALECTS = new Set([
  'https://json-schema.org/draft/2020-12/schema',
  'https://json-schema.org/draft/2019-09/schema',
  'http://json-schema.org/draft-07/schema',
  'http://json-schema.org/draft-07/schema#',
  'https://json-schema.org/draft-07/schema',
  'https://json-schema.org/draft-07/schema#',
  'https://json-schema.org/draft/2020-12/schema#',
  'https://json-schema.org/draft/2019-09/schema#'
])

const ANNOTATIONS = new Set([
  'title',
  'description',
  'default',
  'examples',
  'example',
  'deprecated',
  'readOnly',
  'writeOnly',
  '$comment',
  '$schema',
  '$defs',
  'definitions',
  'contentMediaType',
  'contentEncoding'
])

const TEXT_LIMIT = 1000

interface Entry {
  readonly raw: unknown
  /** References followed on the path from the root to this schema, used to detect cycles. */
  readonly trail: readonly string[]
}

interface Facets {
  types?: Set<string>
  nullBranch: boolean
  excludesNull: boolean
  enums?: Primitive[]
  patterns: string[]
  minLength?: number
  maxLength?: number
  minimum?: number
  maximum?: number
  exclusiveMinimum?: number
  exclusiveMaximum?: number
  minItems?: number
  maxItems?: number
  uniqueItems: boolean
  format?: string
  properties: Map<string, Entry[]>
  hasProperties: boolean
  required: Set<string>
  items: Entry[]
  title?: string
  description?: string
  hasDefault: boolean
  default?: unknown
  readOnly: boolean
  deprecated: boolean
  bad?: { reason: UnsupportedReason; keyword?: string }
}

interface Context {
  readonly document: unknown
  readonly problems: SchemaProblem[]
  readonly seen: Set<string>
  fieldCount: number
  truncated: boolean
}

export function compileSchema(document: unknown): CompiledSchema {
  const context: Context = { document, problems: [], seen: new Set(), fieldCount: 0, truncated: false }
  if (estimateSize(document, LIMITS.schemaBytes) > LIMITS.schemaBytes) {
    note(context, 'tooLarge', '')
    return finish(context, undefined)
  }
  if (document === true || !isPlainObject(document)) {
    note(context, 'root', '')
    return finish(context, undefined)
  }
  const dialect = document.$schema
  if (dialect !== undefined && (typeof dialect !== 'string' || !DIALECTS.has(dialect))) {
    note(context, 'dialect', '', '$schema')
    return finish(context, undefined)
  }
  const root = compileEntries([{ raw: document, trail: ['#'] }], context, '', 0)
  if (root.kind !== 'object' && root.kind !== 'unsupported') note(context, 'root', '')
  return finish(context, root)
}

function finish(context: Context, root: SchemaNode | undefined): CompiledSchema {
  const writable =
    root !== undefined && root.kind === 'object' && context.problems.length === 0 && !context.truncated
  return {
    root,
    problems: context.problems,
    truncated: context.truncated,
    fieldCount: context.fieldCount,
    writable
  }
}

function note(context: Context, reason: UnsupportedReason, pointer: string, keyword?: string): void {
  const id = `${reason}|${pointer}|${keyword ?? ''}`
  if (context.seen.has(id) || context.problems.length >= MAX_PROBLEMS) return
  context.seen.add(id)
  context.problems.push(keyword === undefined ? { reason, pointer } : { reason, pointer, keyword })
}

function unsupported(
  context: Context,
  reason: UnsupportedReason,
  pointer: string,
  keyword?: string
): UnsupportedNode {
  note(context, reason, pointer, keyword)
  return {
    kind: 'unsupported',
    reason,
    ...(keyword === undefined ? {} : { keyword }),
    nullable: false,
    meta: EMPTY_META
  }
}

const EMPTY_META: NodeMeta = Object.freeze({ hasDefault: false, readOnly: false, deprecated: false })

function newFacets(): Facets {
  return {
    nullBranch: false,
    excludesNull: false,
    patterns: [],
    uniqueItems: false,
    properties: new Map(),
    hasProperties: false,
    required: new Set(),
    items: [],
    hasDefault: false,
    readOnly: false,
    deprecated: false
  }
}

function bad(facets: Facets, reason: UnsupportedReason, keyword?: string): void {
  if (!facets.bad) facets.bad = keyword === undefined ? { reason } : { reason, keyword }
}

function compileEntries(entries: Entry[], context: Context, pointer: string, depth: number): SchemaNode {
  if (depth > LIMITS.depth) {
    context.truncated = true
    return unsupported(context, 'depth', pointer)
  }
  const facets = gather(entries, context)
  if (facets.bad) return unsupported(context, facets.bad.reason, pointer, facets.bad.keyword)

  const meta: NodeMeta = {
    ...(facets.title === undefined ? {} : { title: facets.title }),
    ...(facets.description === undefined ? {} : { description: facets.description }),
    hasDefault: facets.hasDefault,
    ...(facets.hasDefault ? { default: facets.default } : {}),
    readOnly: facets.readOnly,
    deprecated: facets.deprecated
  }

  const nullable = facets.nullBranch && !facets.excludesNull
  let kinds: string[] | undefined
  if (facets.types) {
    kinds = [...facets.types].filter(type => type !== 'null')
    if (kinds.length === 0) return unsupported(context, 'type', pointer)
  }
  let enumValues = facets.enums
  if (facets.enums && !kinds) {
    const inferred = new Set(facets.enums.map(value => (typeof value === 'number' ? 'number' : typeof value)))
    if (inferred.size !== 1) return unsupported(context, 'enum', pointer)
    kinds = [[...inferred][0]]
  }
  if (!kinds) {
    if (facets.hasProperties || facets.required.size > 0) kinds = ['object']
    else if (facets.items.length > 0) kinds = ['array']
    else return unsupported(context, 'type', pointer)
  }
  if (kinds.length !== 1) return unsupported(context, 'union', pointer)
  const kind = kinds[0]

  if (enumValues) {
    enumValues = enumValues.filter(value => matchesKind(kind, value))
    if (enumValues.length === 0) return unsupported(context, 'enum', pointer)
  }

  switch (kind) {
    case 'string': {
      if (
        facets.minLength !== undefined &&
        facets.maxLength !== undefined &&
        facets.minLength > facets.maxLength
      ) {
        return unsupported(context, 'conflict', pointer)
      }
      const node: StringNode = {
        kind: 'string',
        nullable,
        meta,
        patterns: facets.patterns,
        ...optional('minLength', facets.minLength),
        ...optional('maxLength', facets.maxLength),
        ...optional('format', facets.format),
        ...optional('enumValues', enumValues)
      }
      return node
    }
    case 'number':
    case 'integer': {
      if (rangeEmpty(facets)) return unsupported(context, 'conflict', pointer)
      const node: NumberNode = {
        kind,
        nullable,
        meta,
        ...optional('minimum', facets.minimum),
        ...optional('maximum', facets.maximum),
        ...optional('exclusiveMinimum', facets.exclusiveMinimum),
        ...optional('exclusiveMaximum', facets.exclusiveMaximum),
        ...optional('enumValues', enumValues)
      }
      return node
    }
    case 'boolean':
      return { kind: 'boolean', nullable, meta, ...optional('enumValues', enumValues) }
    case 'object': {
      if (!facets.hasProperties) return unsupported(context, 'freeform', pointer)
      const properties: ObjectProperty[] = []
      for (const [key, children] of facets.properties) {
        if (context.fieldCount >= LIMITS.fields) {
          context.truncated = true
          note(context, 'limit', pointer)
          break
        }
        context.fieldCount++
        const node = compileEntries(children, context, appendPointer(pointer, key), depth + 1)
        properties.push({ key, required: facets.required.has(key), node })
      }
      for (const key of facets.required) {
        if (!facets.properties.has(key)) {
          // A required name with no declared property can never be provided through generated fields.
          note(context, 'conflict', appendPointer(pointer, key), 'required')
          properties.push({ key, required: true, node: unsupported(context, 'conflict', appendPointer(pointer, key), 'required') })
        }
      }
      return { kind: 'object', nullable, meta, properties }
    }
    case 'array': {
      if (facets.items.length === 0) return unsupported(context, 'type', pointer, 'items')
      if (facets.minItems !== undefined && facets.maxItems !== undefined && facets.minItems > facets.maxItems) {
        return unsupported(context, 'conflict', pointer)
      }
      if (context.fieldCount >= LIMITS.fields) {
        context.truncated = true
        note(context, 'limit', pointer)
        return unsupported(context, 'limit', pointer)
      }
      context.fieldCount++
      const item = compileEntries(facets.items, context, appendPointer(pointer, '*'), depth + 1)
      return {
        kind: 'array',
        nullable,
        meta,
        item,
        uniqueItems: facets.uniqueItems,
        ...optional('minItems', facets.minItems),
        ...optional('maxItems', facets.maxItems)
      }
    }
    default:
      return unsupported(context, 'type', pointer)
  }
}

function optional<K extends string, V>(key: K, value: V | undefined): { [P in K]?: V } {
  return (value === undefined ? {} : { [key]: value }) as { [P in K]?: V }
}

function rangeEmpty(facets: Facets): boolean {
  const lower = facets.minimum
  const upper = facets.maximum
  if (lower !== undefined && upper !== undefined && lower > upper) return true
  if (facets.exclusiveMinimum !== undefined && upper !== undefined && facets.exclusiveMinimum >= upper) return true
  if (facets.exclusiveMaximum !== undefined && lower !== undefined && facets.exclusiveMaximum <= lower) return true
  if (
    facets.exclusiveMinimum !== undefined &&
    facets.exclusiveMaximum !== undefined &&
    facets.exclusiveMinimum >= facets.exclusiveMaximum
  ) {
    return true
  }
  return false
}

function matchesKind(kind: string, value: Primitive): boolean {
  switch (kind) {
    case 'string':
      return typeof value === 'string'
    case 'boolean':
      return typeof value === 'boolean'
    case 'integer':
      return typeof value === 'number' && Number.isSafeInteger(value)
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    default:
      return false
  }
}

function intersectTypes(left: Set<string> | undefined, right: Set<string>): Set<string> {
  if (!left) return right
  const out = new Set<string>()
  for (const type of left) {
    if (right.has(type)) out.add(type)
    else if (type === 'number' && right.has('integer')) out.add('integer')
    else if (type === 'integer' && right.has('number')) out.add('integer')
  }
  return out
}

const KNOWN_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array', 'null'])

// A oneOf null wrapper is safe only when the other branch demonstrably rejects null.
function excludesNull(raw: unknown): boolean {
  if (!isPlainObject(raw)) return false
  return (typeof raw.type === 'string' && raw.type !== 'null') ||
    (Array.isArray(raw.type) && !raw.type.includes('null')) ||
    (Array.isArray(raw.enum) && !raw.enum.includes(null))
}

function isNullSchema(raw: unknown): boolean {
  if (!isPlainObject(raw)) return false
  if (raw.type !== 'null') return false
  for (const key of Object.keys(raw)) {
    if (key !== 'type' && !ANNOTATIONS.has(key) && !key.startsWith('x-')) return false
  }
  return true
}

function gather(entries: Entry[], context: Context): Facets {
  const facets = newFacets()
  const queue: Array<{ raw: unknown; trail: readonly string[]; hops: number; inNonNullBranch?: boolean }> = entries.map(entry => ({
    raw: entry.raw,
    trail: entry.trail,
    hops: 0
  }))
  let guard = 0
  for (let index = 0; index < queue.length; index++) {
    if (++guard > 256) {
      bad(facets, 'limit')
      break
    }
    const { raw, trail, hops, inNonNullBranch } = queue[index]
    if (raw === true) continue
    if (raw === false) {
      bad(facets, 'falseSchema')
      continue
    }
    if (!isPlainObject(raw)) {
      bad(facets, 'keyword')
      continue
    }
    for (const key of Object.keys(raw)) {
      const value = raw[key]
      switch (key) {
        case '$ref': {
          if (typeof value !== 'string') {
            bad(facets, 'keyword', key)
          } else if (!value.startsWith('#')) {
            bad(facets, 'remoteRef', key)
          } else if (hops >= LIMITS.refHops) {
            bad(facets, 'refHops', key)
          } else if (trail.includes(value)) {
            bad(facets, 'cycle', key)
          } else {
            const target = resolveLocalPointer(context.document, value)
            if (!target.found) bad(facets, 'unresolvedRef', key)
            else queue.push({ raw: target.value, trail: [...trail, value], hops: hops + 1, inNonNullBranch })
          }
          break
        }
        case 'type': {
          const names = typeof value === 'string' ? [value] : Array.isArray(value) ? value : undefined
          if (
            !names ||
            names.length === 0 ||
            !names.every((name): name is string => typeof name === 'string' && KNOWN_TYPES.has(name))
          ) {
            bad(facets, 'type', key)
          } else {
            // Constraints in the non-null arm of a union do not constrain its null arm.
            if (!inNonNullBranch) {
              if (names.includes('null')) facets.nullBranch = true
              else facets.excludesNull = true
            }
            facets.types = intersectTypes(facets.types, new Set(names))
          }
          break
        }
        case 'enum':
        case 'const': {
          const values = key === 'const' ? [value] : value
          if (!Array.isArray(values) || values.length === 0 || values.length > LIMITS.enumValues) {
            bad(facets, 'enum', key)
            break
          }
          const allowed: Primitive[] = []
          let nullAllowed = false
          let invalid = false
          for (const item of values) {
            if (item === null) nullAllowed = true
            else if (typeof item === 'string' || typeof item === 'boolean') allowed.push(item)
            else if (typeof item === 'number' && Number.isFinite(item)) allowed.push(item)
            else invalid = true
          }
          if (invalid || (allowed.length === 0 && nullAllowed)) {
            bad(facets, 'enum', key)
            break
          }
          if (!inNonNullBranch) {
            if (nullAllowed) facets.nullBranch = true
            else facets.excludesNull = true
          }
          facets.enums = facets.enums ? facets.enums.filter(existing => allowed.includes(existing)) : allowed
          if (facets.enums.length === 0) bad(facets, 'enum', key)
          break
        }
        case 'minLength':
        case 'maxLength':
        case 'minItems':
        case 'maxItems': {
          if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
            bad(facets, 'numeric', key)
            break
          }
          const lower = key.startsWith('min')
          const current = facets[key]
          facets[key] = current === undefined ? value : lower ? Math.max(current, value) : Math.min(current, value)
          break
        }
        case 'minimum':
        case 'exclusiveMinimum':
        case 'maximum':
        case 'exclusiveMaximum': {
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            bad(facets, 'numeric', key)
            break
          }
          const lower = key.endsWith('inimum')
          const current = facets[key]
          facets[key] = current === undefined ? value : lower ? Math.max(current, value) : Math.min(current, value)
          break
        }
        case 'pattern': {
          // A pattern is recorded for the server to enforce and is never executed in the browser.
          if (typeof value !== 'string' || value.length === 0 || value.length > LIMITS.patternLength) bad(facets, 'pattern', key)
          else if (!facets.patterns.includes(value)) facets.patterns.push(value)
          break
        }
        case 'format':
          if (typeof value !== 'string') bad(facets, 'keyword', key)
          else if (facets.format === undefined) facets.format = value.slice(0, 64)
          break
        case 'uniqueItems':
          if (typeof value !== 'boolean') bad(facets, 'keyword', key)
          else if (value) facets.uniqueItems = true
          break
        case 'properties': {
          if (!isPlainObject(value)) {
            bad(facets, 'keyword', key)
            break
          }
          facets.hasProperties = true
          for (const name of Object.keys(value)) {
            if (name === '__proto__') {
              bad(facets, 'keyword', key)
              continue
            }
            const list = facets.properties.get(name)
            const child: Entry = { raw: value[name], trail }
            if (list) list.push(child)
            else facets.properties.set(name, [child])
          }
          break
        }
        case 'required': {
          if (!Array.isArray(value) || !value.every((name): name is string => typeof name === 'string')) {
            bad(facets, 'keyword', key)
            break
          }
          for (const name of value) {
            if (name === '__proto__') bad(facets, 'keyword', key)
            else facets.required.add(name)
          }
          break
        }
        case 'additionalProperties':
          if (value !== false && value !== true && !(isPlainObject(value) && Object.keys(value).length === 0)) {
            bad(facets, 'freeform', key)
          }
          break
        case 'items':
          if (Array.isArray(value)) bad(facets, 'keyword', key)
          else facets.items.push({ raw: value, trail })
          break
        case 'allOf': {
          if (!Array.isArray(value) || value.length === 0) {
            bad(facets, 'keyword', key)
            break
          }
          for (const branch of value) queue.push({ raw: branch, trail, hops, inNonNullBranch })
          break
        }
        case 'anyOf':
        case 'oneOf': {
          if (!Array.isArray(value) || value.length !== 2) {
            bad(facets, 'union', key)
            break
          }
          const nullIndex = value.findIndex(isNullSchema)
          if (nullIndex < 0 || (isNullSchema(value[0]) && isNullSchema(value[1]))) {
            bad(facets, 'union', key)
            break
          }
          const other = value[1 - nullIndex]
          if (key === 'oneOf' && !excludesNull(other)) {
            bad(facets, 'union', key)
            break
          }
          facets.nullBranch = true
          queue.push({ raw: other, trail, hops, inNonNullBranch: true })
          break
        }
        case 'title':
        case 'description':
          if (typeof value === 'string' && facets[key] === undefined) facets[key] = value.slice(0, TEXT_LIMIT)
          break
        case 'default': {
          if (!facets.hasDefault) {
            const copy = cloneJson(value, 16 * 1024)
            if (copy.ok) {
              facets.hasDefault = true
              facets.default = copy.value
            }
          }
          break
        }
        case 'readOnly':
          if (value === true) facets.readOnly = true
          break
        case 'deprecated':
          if (value === true) facets.deprecated = true
          break
        default:
          if (!ANNOTATIONS.has(key) && !key.startsWith('x-')) bad(facets, 'keyword', key)
      }
    }
  }
  return facets
}
