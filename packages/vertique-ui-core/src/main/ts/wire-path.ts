// Safe origin-relative paths and queries. DOM-free.

const RESERVED_EXTRA = /[!'()*]/g

function strictEncode(value: string): string {
  // encodeURIComponent leaves !'()* alone; encode them too so a segment never carries a delimiter
  return encodeURIComponent(value).replace(
    RESERVED_EXTRA,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  )
}

/**
 * Encodes one path segment. Throws on an empty value and on any value that is, or contains between
 * slashes or backslashes, the traversal segments "." and "..".
 * A slash, backslash, question mark, hash or percent in the value is encoded, never interpreted.
 */
export function segment(value: string): string {
  if (typeof value !== 'string') {
    throw new TypeError('segment: expected a string')
  }
  if (value.length === 0) {
    throw new RangeError('segment: empty value')
  }
  for (const part of value.split(/[/\\]/)) {
    if (part === '.' || part === '..') {
      throw new RangeError('segment: traversal segment')
    }
  }
  return strictEncode(value)
}

export type QueryValue = string | number | boolean | undefined | null

/**
 * Builds a query string, "?a=b&c=d", or the empty string when no parameter has a value. Undefined and
 * null are omitted; keys keep insertion order. A non-finite number or an integer outside the safe
 * range throws, because it already lost precision.
 */
export function query(params: Record<string, QueryValue>): string {
  const parts: string[] = []
  for (const key of Object.keys(params)) {
    const value = params[key]
    if (value === undefined || value === null) {
      continue
    }
    if (key.length === 0) {
      throw new RangeError('query: empty parameter name')
    }
    let text: string
    if (typeof value === 'string') {
      text = value
    } else if (typeof value === 'boolean') {
      text = value ? 'true' : 'false'
    } else if (typeof value === 'number') {
      if (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))) {
        throw new RangeError(`query: unsafe number for "${key}"`)
      }
      text = String(value)
    } else {
      throw new TypeError(`query: unsupported value for "${key}"`)
    }
    parts.push(`${strictEncode(key)}=${strictEncode(text)}`)
  }
  return parts.length === 0 ? '' : `?${parts.join('&')}`
}

const PATH_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*$/
const QUERY_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@%/?]*$/
const PERCENT_ESCAPE = /%(?![0-9A-Fa-f]{2})/

/**
 * Returns a reason when the path is not a safe origin-relative path with an optional query, otherwise
 * undefined. Rejects schemes and authorities, protocol-relative and backslash forms, fragments,
 * whitespace and control characters, non-ASCII, malformed escapes and dot segments, including
 * percent-encoded ones.
 */
export function unsafePath(path: unknown): string | undefined {
  if (typeof path !== 'string' || path.length === 0) {
    return 'path must be a non-empty string'
  }
  if (path.length > 8192) {
    return 'path too long'
  }
  if (path.charCodeAt(0) !== 0x2f) {
    return 'path must start with a single slash'
  }
  if (path.charCodeAt(1) === 0x2f) {
    return 'protocol-relative path'
  }
  const queryAt = path.indexOf('?')
  const pathPart = queryAt < 0 ? path : path.slice(0, queryAt)
  const queryPart = queryAt < 0 ? '' : path.slice(queryAt + 1)
  if (!PATH_CHARS.test(pathPart) || !QUERY_CHARS.test(queryPart)) {
    return 'path contains a character that must be percent-encoded'
  }
  if (PERCENT_ESCAPE.test(pathPart) || PERCENT_ESCAPE.test(queryPart)) {
    return 'path contains a malformed percent escape'
  }
  if (pathPart.includes('//')) {
    return 'path contains an empty segment'
  }
  const segments = pathPart.split('/')
  for (let i = 1; i < segments.length; i++) {
    let decoded: string
    try {
      decoded = decodeURIComponent(segments[i]!)
    } catch {
      return 'path contains an invalid percent-encoded sequence'
    }
    for (const part of decoded.split(/[/\\]/)) {
      if (part === '.' || part === '..') {
        return 'path contains a dot segment'
      }
    }
  }
  return undefined
}
