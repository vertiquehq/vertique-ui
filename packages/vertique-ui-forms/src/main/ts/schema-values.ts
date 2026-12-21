// Pure helpers for untrusted JSON values: bounded size estimation, safe cloning, pointers and equality.
// No DOM and no framework imports so that every consumer can reuse them and tests run anywhere.

export const LIMITS = Object.freeze({
  /** Largest accepted schema document, measured as an estimate of its JSON text length. */
  schemaBytes: 256 * 1024,
  /** Largest accepted projected model, measured the same way. */
  modelBytes: 1024 * 1024,
  /** Deepest nesting of objects and arrays in a schema or value. */
  depth: 12,
  /** Most fields generated from one schema after references expand. */
  fields: 500,
  /** Most array items edited or displayed in one section. */
  arrayItems: 100,
  /** Longest chain of local reference hops. */
  refHops: 16,
  /** Longest accepted pattern source. */
  patternLength: 256,
  /** Most values in one enumeration. */
  enumValues: 500
})

export type JsonObject = { [key: string]: unknown }

export function isPlainObject(value: unknown): value is JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function hasOwn(target: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(target, key)
}

/** Assigns an own property without invoking a setter such as `__proto__`. */
export function setOwn(target: JsonObject, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true })
}

/**
 * Estimates the JSON text size of a value, stopping as soon as `limit` is exceeded.
 * Iterative, so a deep or cyclic structure cannot exhaust the stack. A cycle or an unsupported
 * type reports as over the limit.
 */
export function estimateSize(value: unknown, limit: number): number {
  let size = 0
  const stack: unknown[] = [value]
  const seen = new Set<object>()
  let steps = 0
  while (stack.length > 0) {
    const current = stack.pop()
    if (++steps > limit) return limit + 1
    switch (typeof current) {
      case 'string':
        size += current.length + 2
        break
      case 'number':
        if (!Number.isFinite(current)) return limit + 1
        size += 8
        break
      case 'boolean':
        size += 5
        break
      case 'undefined':
        break
      case 'object': {
        if (current === null) {
          size += 4
          break
        }
        if (seen.has(current)) return limit + 1
        seen.add(current)
        if (Array.isArray(current)) {
          size += 2 + current.length
          for (let i = 0; i < current.length; i++) stack.push(current[i])
        } else {
          if (!isPlainObject(current)) return limit + 1
          const keys = Object.keys(current)
          size += 2 + keys.length * 2
          for (const key of keys) {
            size += key.length + 2
            stack.push(current[key])
          }
        }
        break
      }
      default:
        return limit + 1
    }
    if (size > limit) return size
  }
  return size
}

export type CloneResult = { ok: true; value: unknown } | { ok: false }

/**
 * Copies a value that must be plain JSON: null, booleans, strings, finite numbers, arrays and plain
 * objects. Rejects functions, symbols, bigint, class instances, cycles, excess depth and excess size.
 * `undefined` members of objects are dropped, as JSON.stringify would.
 */
export function cloneJson(
  value: unknown,
  maxBytes: number = LIMITS.modelBytes,
  maxDepth: number = LIMITS.depth + 1
): CloneResult {
  if (estimateSize(value, maxBytes) > maxBytes) return { ok: false }
  let failed = false
  const copy = (current: unknown, depth: number): unknown => {
    if (failed) return null
    if (depth > maxDepth) {
      failed = true
      return null
    }
    if (current === null || typeof current === 'string' || typeof current === 'boolean') return current
    if (typeof current === 'number') {
      if (Number.isFinite(current)) return current
      failed = true
      return null
    }
    if (Array.isArray(current)) {
      const out: unknown[] = []
      for (const item of current) {
        if (item === undefined) {
          failed = true
          return null
        }
        out.push(copy(item, depth + 1))
      }
      return out
    }
    if (isPlainObject(current)) {
      const out: JsonObject = {}
      for (const key of Object.keys(current)) {
        const item = current[key]
        if (item === undefined) continue
        setOwn(out, key, copy(item, depth + 1))
      }
      return out
    }
    failed = true
    return null
  }
  const result = copy(value, 0)
  return failed ? { ok: false } : { ok: true, value: result }
}

/** Copies a projected model. Its embedded schema nests two levels per field, so depth is bounded generously. */
export function cloneModel(value: unknown): CloneResult {
  return cloneJson(value, LIMITS.modelBytes, 64)
}

const keys = new WeakMap<object, string>()

/**
 * A comparable fingerprint of a JSON document's content, computed once per object. Over-large or
 * non-JSON documents get a unique key so they never compare equal to anything.
 */
export function contentKey(value: unknown, limit: number = LIMITS.modelBytes): string {
  if (value === undefined) return ''
  if (value !== null && typeof value === 'object') {
    const hit = keys.get(value)
    if (hit !== undefined) return hit
  }
  let key: string
  if (estimateSize(value, limit) > limit) {
    key = `unkeyed:${++unkeyed}`
  } else {
    try {
      key = JSON.stringify(value) ?? ''
    } catch {
      key = `unkeyed:${++unkeyed}`
    }
  }
  if (value !== null && typeof value === 'object') keys.set(value, key)
  return key
}
let unkeyed = 0

export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a === 'number' && typeof b === 'number') return Number.isNaN(a) && Number.isNaN(b)
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(b)) return false
  const left = a as JsonObject
  const right = b as JsonObject
  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  for (const key of keys) {
    if (!hasOwn(right, key) || !deepEqual(left[key], right[key])) return false
  }
  return true
}

// ---- JSON Pointer (RFC 6901) -------------------------------------------------------------------

export function escapeSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1')
}

export function unescapeSegment(segment: string): string | undefined {
  if (/~(?![01])/.test(segment) || segment.endsWith('~')) return undefined
  return segment.replace(/~1/g, '/').replace(/~0/g, '~')
}

export function appendPointer(base: string, segment: string | number): string {
  return `${base}/${typeof segment === 'number' ? String(segment) : escapeSegment(segment)}`
}

/** Splits a JSON Pointer into segments, or returns undefined when it is malformed. */
export function parsePointer(pointer: string): string[] | undefined {
  if (pointer === '') return []
  if (!pointer.startsWith('/')) return undefined
  const out: string[] = []
  for (const raw of pointer.slice(1).split('/')) {
    const segment = unescapeSegment(raw)
    if (segment === undefined) return undefined
    out.push(segment)
  }
  return out
}

/** Resolves a local reference target (`#` or `#/a/b`) inside a document, own properties only. */
export function resolveLocalPointer(document: unknown, ref: string): { found: boolean; value?: unknown } {
  if (ref === '#') return { found: true, value: document }
  if (!ref.startsWith('#/')) return { found: false }
  let decoded: string
  try {
    decoded = decodeURIComponent(ref.slice(1))
  } catch {
    return { found: false }
  }
  const segments = parsePointer(decoded)
  if (!segments) return { found: false }
  let current: unknown = document
  for (const segment of segments) {
    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/.test(segment)) return { found: false }
      const index = Number(segment)
      if (index >= current.length) return { found: false }
      current = current[index]
    } else if (isPlainObject(current) && hasOwn(current, segment)) {
      current = current[segment]
    } else {
      return { found: false }
    }
  }
  return { found: true, value: current }
}

/** Replaces array indexes (all-digit segments) with `*` so hints can address every row. */
export function wildcardPointer(pointer: string): string {
  const segments = parsePointer(pointer)
  if (!segments) return pointer
  return segments.map(segment => `/${/^(0|[1-9][0-9]*)$/.test(segment) ? '*' : escapeSegment(segment)}`).join('')
}

/** Reads a value at a pointer from plain data, own properties only. */
export function readPointer(root: unknown, pointer: string): { found: boolean; value?: unknown } {
  const segments = parsePointer(pointer)
  if (!segments) return { found: false }
  let current = root
  for (const segment of segments) {
    if (Array.isArray(current)) {
      if (!/^(0|[1-9][0-9]*)$/.test(segment)) return { found: false }
      const index = Number(segment)
      if (index >= current.length) return { found: false }
      current = current[index]
    } else if (isPlainObject(current) && hasOwn(current, segment)) {
      current = current[segment]
    } else {
      return { found: false }
    }
  }
  return { found: true, value: current }
}

export const MAX_SAFE = Number.MAX_SAFE_INTEGER

/** True when `text` is a canonical decimal integer token whose magnitude is a safe integer. */
export function isSafeIntegerText(text: string): boolean {
  if (!/^(0|-?[1-9][0-9]*)$/.test(text)) return false
  if (text.length > 17) return false
  return Math.abs(Number(text)) <= MAX_SAFE
}
