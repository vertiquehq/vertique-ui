// Display hints from the authorized projection. A hint can relabel, reorder, group or pick a registered
// widget for a field that already exists in the schema. It can never create a field, hide one, change
// validation or add a permission, and none of it is ever transmitted.

import { hasOwn, isPlainObject, wildcardPointer, type JsonObject } from './schema-values.js'

export type HintScalar = string | number | boolean

export interface FieldHint {
  readonly label?: string | Readonly<Record<string, string>>
  readonly description?: string | Readonly<Record<string, string>>
  readonly placeholder?: string
  readonly group?: string
  readonly order?: number
  readonly widget?: string
  /** All scalar members, for widgets. Members ending in `Path` name a pointer to a dependency value. */
  readonly members: Readonly<Record<string, HintScalar>>
}

export type HintMap = ReadonlyMap<string, FieldHint>

const MAX_HINTS = 1000
const MAX_MEMBERS = 20
const MEMBER_KEY = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/
const LABEL_MAX = 200
const DESCRIPTION_MAX = 500

function text(value: unknown, max: number): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined
}

function localizedMap(value: unknown, max: number): string | Record<string, string> | undefined {
  const plain = text(value, max)
  if (plain !== undefined) return plain
  if (!isPlainObject(value)) return undefined
  const out: Record<string, string> = {}
  let count = 0
  for (const key of Object.keys(value)) {
    if (++count > 20) break
    const entry = text(value[key], max)
    if (entry !== undefined && /^[A-Za-z]{1,8}(-[A-Za-z0-9]{1,8}){0,3}$/.test(key)) out[key.toLowerCase()] = entry
  }
  return count > 0 && Object.keys(out).length > 0 ? out : undefined
}

export function readHints(raw: unknown): HintMap {
  const out = new Map<string, FieldHint>()
  if (!isPlainObject(raw)) return out
  let count = 0
  for (const pointer of Object.keys(raw)) {
    if (++count > MAX_HINTS) break
    if (pointer !== '' && !pointer.startsWith('/')) continue
    const source = raw[pointer]
    if (!isPlainObject(source)) continue
    out.set(pointer, readHint(source))
  }
  return out
}

function readHint(source: JsonObject): FieldHint {
  const members: Record<string, HintScalar> = {}
  let count = 0
  for (const key of Object.keys(source)) {
    if (++count > MAX_MEMBERS) break
    const value = source[key]
    if (!MEMBER_KEY.test(key)) continue
    if (typeof value === 'string') members[key] = value.slice(0, LABEL_MAX)
    else if (typeof value === 'number' && Number.isFinite(value)) members[key] = value
    else if (typeof value === 'boolean') members[key] = value
  }
  const label = localizedMap(source.label, LABEL_MAX)
  const description = localizedMap(source.description ?? source.help, DESCRIPTION_MAX)
  const placeholder = text(source.placeholder, LABEL_MAX)
  const group = text(source.group, 100)
  const widget = typeof source.widget === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(source.widget) ? source.widget : undefined
  const order = typeof source.order === 'number' && Number.isFinite(source.order) ? source.order : undefined
  return {
    ...(label === undefined ? {} : { label }),
    ...(description === undefined ? {} : { description }),
    ...(placeholder === undefined ? {} : { placeholder }),
    ...(group === undefined ? {} : { group }),
    ...(order === undefined ? {} : { order }),
    ...(widget === undefined ? {} : { widget }),
    members
  }
}

/** Finds the hint for a data pointer: the exact path first, then the same path with array indexes as `*`. */
export function lookupHint(hints: HintMap, pointer: string): FieldHint | undefined {
  return hints.get(pointer) ?? hints.get(wildcardPointer(pointer))
}

/** Chooses text in the user's language: exact tag, primary subtag, then English, then any. */
export function localizedText(value: string | Readonly<Record<string, string>> | undefined, language: string): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') return value
  const tag = language.toLowerCase()
  const primary = tag.split('-')[0]
  for (const candidate of [tag, primary, 'en']) {
    if (hasOwn(value, candidate)) return value[candidate]
  }
  const first = Object.keys(value)[0]
  return first === undefined ? undefined : value[first]
}

/** A readable label from a property key: `amountEur` becomes `Amount eur`. */
export function humanize(key: string): string {
  const spaced = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_\-.]+/g, ' ')
    .trim()
    .toLowerCase()
  if (spaced === '') return key
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
