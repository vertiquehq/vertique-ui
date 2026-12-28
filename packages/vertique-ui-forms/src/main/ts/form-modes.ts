// Field modes: which values the application supplies itself. The host sets a mode per JSON Pointer from its own
// code, never from hints, so one schema serves create, edit and review screens. A hidden value is still in the
// page and in the value; the server must derive or verify anything it trusts.

import { appendPointer, isPlainObject, parsePointer, wildcardPointer } from './schema-values.js'

/**
 * `editable` (the default) is shown and edited. `readonly` is shown, not edited and submitted from the prefill.
 * `hidden` is not shown and submitted from the prefill. `excluded` is not shown, not submitted and not required:
 * the host adds the value before sending.
 */
export type FieldMode = 'editable' | 'readonly' | 'hidden' | 'excluded'

/** Modes keyed by JSON Pointer. A row may use `*` in place of its index. */
export type FieldModes = Readonly<Record<string, FieldMode>>

export type ModeMap = ReadonlyMap<string, FieldMode>

const MAX_MODES = 1000
const RANK: Readonly<Record<FieldMode, number>> = { editable: 0, readonly: 1, hidden: 2, excluded: 3 }
const EMPTY: ModeMap = new Map()
const cache = new WeakMap<object, ModeMap>()

/** Reads host modes. An unknown mode counts as `readonly`, so a typo never makes a field editable. */
export function readFieldModes(raw: unknown): ModeMap {
  if (!isPlainObject(raw)) return EMPTY
  const hit = cache.get(raw)
  if (hit) return hit
  const out = new Map<string, FieldMode>()
  let count = 0
  for (const pointer of Object.keys(raw)) {
    if (++count > MAX_MODES) break
    if (pointer === '' || parsePointer(pointer) === undefined) continue
    const value = raw[pointer]
    out.set(pointer, typeof value === 'string' && Object.hasOwn(RANK, value) ? (value as FieldMode) : 'readonly')
  }
  cache.set(raw, out)
  return out
}

function prefixes(pointer: string): string[] {
  const segments = parsePointer(pointer)
  if (!segments) return []
  const out: string[] = []
  let current = ''
  for (const segment of segments) {
    current = appendPointer(current, segment)
    out.push(current)
  }
  return out
}

/** The strictest mode set on the field or on any field that contains it. */
export function modeAt(modes: ModeMap, pointer: string): FieldMode {
  if (modes.size === 0) return 'editable'
  let best: FieldMode = 'editable'
  for (const prefix of prefixes(pointer)) {
    const mode = modes.get(prefix) ?? modes.get(wildcardPointer(prefix))
    if (mode !== undefined && RANK[mode] > RANK[best]) best = mode
    if (best === 'excluded') break
  }
  return best
}

export function isExcluded(modes: ModeMap, pointer: string): boolean {
  return modeAt(modes, pointer) === 'excluded'
}

/**
 * True when nothing at or inside `pointer` is supplied by the application, so a write there cannot replace a
 * supplied value. Writing the root, a parent object or an array's rows is refused when a field inside it is
 * read-only or hidden. Excluded fields inside do not count: they are never in the value.
 */
export function writable(modes: ModeMap, pointer: string): boolean {
  if (modeAt(modes, pointer) !== 'editable') return false
  const target = parsePointer(pointer)
  if (!target) return false
  for (const [key, mode] of modes) {
    if (mode === 'editable' || mode === 'excluded') continue
    const segments = parsePointer(key)
    if (!segments || segments.length <= target.length) continue
    if (target.every((segment, index) => segments[index] === segment || (segments[index] === '*' && /^(0|[1-9][0-9]*)$/.test(segment)))) {
      return false
    }
  }
  return true
}
