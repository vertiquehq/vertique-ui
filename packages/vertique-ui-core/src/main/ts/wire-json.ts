// Lossless JSON for the wire boundary. DOM-free, no eval, no regular-expression rewriting of the text.
//
// parseJson keeps integer tokens that a JavaScript number cannot hold as canonical decimal strings.
// stringifyJson writes bigint values as unquoted integer tokens and refuses a number that already lost
// precision, so a rounded value can never reach the server.

const MAX_DEPTH = 256
const INT64_MAX = '9223372036854775807'
const INT64_MIN_MAGNITUDE = '9223372036854775808'

/** Compares two canonical non-negative decimal digit strings by exact integer value. */
function compareMagnitude(a: string, b: string): number {
  if (a.length !== b.length) {
    return a.length < b.length ? -1 : 1
  }
  if (a === b) {
    return 0
  }
  return a < b ? -1 : 1
}

function isDigits(text: string): boolean {
  if (text.length === 0) {
    return false
  }
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 48 || c > 57) {
      return false
    }
  }
  return true
}

/** True for canonical digits: no sign, no leading zero except the single digit zero. */
function isCanonicalDigits(text: string): boolean {
  return isDigits(text) && (text === '0' || text.charCodeAt(0) !== 48)
}

/** Whether a canonical signed decimal fits the signed 64-bit range. */
export function fitsSigned64(canonical: string): boolean {
  if (canonical.startsWith('-')) {
    const magnitude = canonical.slice(1)
    return isCanonicalDigits(magnitude) && magnitude !== '0'
      && compareMagnitude(magnitude, INT64_MIN_MAGNITUDE) <= 0
  }
  return isCanonicalDigits(canonical) && compareMagnitude(canonical, INT64_MAX) <= 0
}

/**
 * Canonical non-negative decimal string in the signed 64-bit range, from a canonical string, a safe
 * integer number or a bigint. Throws on anything noncanonical, negative, fractional, unsafe or too large.
 */
export function decimal(value: unknown): string {
  let text: string
  if (typeof value === 'string') {
    text = value
  } else if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) {
      throw new RangeError('decimal: expected a safe non-negative integer')
    }
    text = String(value)
  } else if (typeof value === 'bigint') {
    text = value.toString()
  } else {
    throw new TypeError('decimal: expected a string, safe integer or bigint')
  }
  if (!isCanonicalDigits(text)) {
    throw new RangeError('decimal: expected canonical non-negative digits')
  }
  if (compareMagnitude(text, INT64_MAX) > 0) {
    throw new RangeError('decimal: value exceeds the signed 64-bit range')
  }
  return text
}

/** Exact comparison of two canonical non-negative decimal strings. Lexical comparison is wrong. */
export function compareDecimal(a: string, b: string): number {
  const left = decimal(a)
  const right = decimal(b)
  return compareMagnitude(left, right)
}

// ---------------------------------------------------------------------------------------------------
// Parsing

class Reader {
  private pos = 0

  constructor(private readonly text: string) {}

  parseDocument(): unknown {
    this.skipWhitespace()
    const value = this.value(0)
    this.skipWhitespace()
    if (this.pos !== this.text.length) {
      throw this.fail('unexpected trailing content')
    }
    return value
  }

  private fail(message: string): SyntaxError {
    return new SyntaxError(`Invalid JSON at ${this.pos}: ${message}`)
  }

  private skipWhitespace(): void {
    const text = this.text
    while (this.pos < text.length) {
      const c = text.charCodeAt(this.pos)
      if (c === 0x20 || c === 0x0a || c === 0x0d || c === 0x09) {
        this.pos++
      } else {
        return
      }
    }
  }

  private value(depth: number): unknown {
    if (depth > MAX_DEPTH) {
      throw this.fail('nesting too deep')
    }
    if (this.pos >= this.text.length) {
      throw this.fail('unexpected end')
    }
    const c = this.text.charCodeAt(this.pos)
    switch (c) {
      case 0x7b: // {
        return this.object(depth)
      case 0x5b: // [
        return this.array(depth)
      case 0x22: // "
        return this.string()
      case 0x74:
        return this.literal('true', true)
      case 0x66:
        return this.literal('false', false)
      case 0x6e:
        return this.literal('null', null)
      default:
        if (c === 0x2d || (c >= 0x30 && c <= 0x39)) {
          return this.number()
        }
        throw this.fail('unexpected character')
    }
  }

  private literal<T>(word: string, result: T): T {
    if (this.text.startsWith(word, this.pos)) {
      this.pos += word.length
      return result
    }
    throw this.fail('unexpected token')
  }

  private object(depth: number): Record<string, unknown> {
    const result: Record<string, unknown> = {}
    this.pos++ // {
    this.skipWhitespace()
    if (this.text.charCodeAt(this.pos) === 0x7d) {
      this.pos++
      return result
    }
    for (;;) {
      this.skipWhitespace()
      if (this.text.charCodeAt(this.pos) !== 0x22) {
        throw this.fail('expected a property name')
      }
      const key = this.string()
      this.skipWhitespace()
      if (this.text.charCodeAt(this.pos) !== 0x3a) {
        throw this.fail('expected a colon')
      }
      this.pos++
      this.skipWhitespace()
      const member = this.value(depth + 1)
      // defineProperty keeps an own "__proto__" member from replacing the prototype
      Object.defineProperty(result, key, {
        value: member, enumerable: true, writable: true, configurable: true
      })
      this.skipWhitespace()
      const next = this.text.charCodeAt(this.pos)
      if (next === 0x2c) {
        this.pos++
      } else if (next === 0x7d) {
        this.pos++
        return result
      } else {
        throw this.fail('expected a comma or closing brace')
      }
    }
  }

  private array(depth: number): unknown[] {
    const result: unknown[] = []
    this.pos++ // [
    this.skipWhitespace()
    if (this.text.charCodeAt(this.pos) === 0x5d) {
      this.pos++
      return result
    }
    for (;;) {
      this.skipWhitespace()
      result.push(this.value(depth + 1))
      this.skipWhitespace()
      const next = this.text.charCodeAt(this.pos)
      if (next === 0x2c) {
        this.pos++
      } else if (next === 0x5d) {
        this.pos++
        return result
      } else {
        throw this.fail('expected a comma or closing bracket')
      }
    }
  }

  private string(): string {
    const text = this.text
    this.pos++ // opening quote
    let out = ''
    let start = this.pos
    for (;;) {
      if (this.pos >= text.length) {
        throw this.fail('unterminated string')
      }
      const c = text.charCodeAt(this.pos)
      if (c === 0x22) {
        out += text.slice(start, this.pos)
        this.pos++
        return out
      }
      if (c < 0x20) {
        throw this.fail('control character in string')
      }
      if (c === 0x5c) {
        out += text.slice(start, this.pos)
        this.pos++
        const e = text.charCodeAt(this.pos)
        switch (e) {
          case 0x22: out += '"'; break
          case 0x5c: out += '\\'; break
          case 0x2f: out += '/'; break
          case 0x62: out += '\b'; break
          case 0x66: out += '\f'; break
          case 0x6e: out += '\n'; break
          case 0x72: out += '\r'; break
          case 0x74: out += '\t'; break
          case 0x75: {
            let code = 0
            for (let i = 1; i <= 4; i++) {
              const h = hexValue(text.charCodeAt(this.pos + i))
              if (h < 0) {
                throw this.fail('invalid unicode escape')
              }
              code = code * 16 + h
            }
            out += String.fromCharCode(code)
            this.pos += 4
            break
          }
          default:
            throw this.fail('invalid escape')
        }
        this.pos++
        start = this.pos
      } else {
        this.pos++
      }
    }
  }

  private number(): unknown {
    const text = this.text
    const begin = this.pos
    let p = this.pos
    if (text.charCodeAt(p) === 0x2d) {
      p++
    }
    if (text.charCodeAt(p) === 0x30) {
      p++
    } else if (isDigit(text.charCodeAt(p))) {
      while (isDigit(text.charCodeAt(p))) {
        p++
      }
    } else {
      this.pos = p
      throw this.fail('invalid number')
    }
    let integral = true
    if (text.charCodeAt(p) === 0x2e) {
      integral = false
      p++
      if (!isDigit(text.charCodeAt(p))) {
        this.pos = p
        throw this.fail('invalid number')
      }
      while (isDigit(text.charCodeAt(p))) {
        p++
      }
    }
    const e = text.charCodeAt(p)
    if (e === 0x65 || e === 0x45) {
      integral = false
      p++
      const sign = text.charCodeAt(p)
      if (sign === 0x2b || sign === 0x2d) {
        p++
      }
      if (!isDigit(text.charCodeAt(p))) {
        this.pos = p
        throw this.fail('invalid number')
      }
      while (isDigit(text.charCodeAt(p))) {
        p++
      }
    }
    this.pos = p
    const token = text.slice(begin, p)
    if (integral) {
      const asNumber = Number(token)
      if (Number.isSafeInteger(asNumber)) {
        return asNumber
      }
      // exact integer token outside the safe range: keep it as its canonical decimal string
      return token
    }
    const parsed = Number(token)
    if (!Number.isFinite(parsed)) {
      throw this.fail('number out of range')
    }
    // A rounded fraction must never become an apparently safe integer precondition.
    if (Number.isInteger(parsed)) {
      const [mantissa, exponent = '0'] = token.toLowerCase().split('e')
      const digits = mantissa!.replace(/[-.]/g, '').replace(/^0+/, '')
      const scale = (mantissa!.split('.')[1]?.length ?? 0) - Number(exponent)
      if (!Number.isSafeInteger(parsed) || (digits && scale > 0 &&
          (scale > digits.length || /[1-9]/.test(digits.slice(-scale))))) {
        throw this.fail('inexact integer')
      }
    }
    return parsed
  }
}

function isDigit(c: number): boolean {
  return c >= 0x30 && c <= 0x39
}

function hexValue(c: number): number {
  if (c >= 0x30 && c <= 0x39) {
    return c - 0x30
  }
  if (c >= 0x41 && c <= 0x46) {
    return c - 0x41 + 10
  }
  if (c >= 0x61 && c <= 0x66) {
    return c - 0x61 + 10
  }
  return -1
}

/**
 * Parses JSON text. Integer tokens outside the safe-integer range come back as their exact decimal
 * string; safe integers and fractional numbers come back as numbers. Throws SyntaxError on any
 * deviation from RFC 8259 (including a byte-order mark, trailing content and excessive nesting).
 */
export function parseJson(text: string): unknown {
  if (typeof text !== 'string') {
    throw new TypeError('parseJson: expected text')
  }
  return new Reader(text).parseDocument()
}

// ---------------------------------------------------------------------------------------------------
// Serialization

function writeString(value: string): string {
  // JSON.stringify escapes quotes, controls and lone surrogates (well-formed JSON.stringify)
  return JSON.stringify(value)
}

function write(value: unknown, stack: object[]): string | undefined {
  if (value === null) {
    return 'null'
  }
  switch (typeof value) {
    case 'string':
      return writeString(value)
    case 'boolean':
      return value ? 'true' : 'false'
    case 'number':
      if (!Number.isFinite(value)) {
        throw new RangeError('stringifyJson: non-finite number')
      }
      if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
        throw new RangeError('stringifyJson: unsafe integer number; pass a bigint or a decimal string')
      }
      return Object.is(value, -0) ? '0' : String(value)
    case 'bigint': {
      const text = value.toString()
      if (!fitsSigned64(text)) {
        throw new RangeError('stringifyJson: bigint outside the signed 64-bit range')
      }
      return text
    }
    case 'undefined':
      return undefined
    case 'object':
      break
    default:
      throw new TypeError(`stringifyJson: unsupported ${typeof value} value`)
  }
  const object = value as object
  if (stack.length >= MAX_DEPTH) {
    throw new RangeError('stringifyJson: nesting too deep')
  }
  if (stack.includes(object)) {
    throw new TypeError('stringifyJson: cyclic structure')
  }
  const toJson = (object as { toJSON?: unknown }).toJSON
  if (typeof toJson === 'function') {
    return write(toJson.call(object), stack)
  }
  if (object instanceof Number || object instanceof String || object instanceof Boolean) {
    return write(object.valueOf(), stack)
  }
  stack.push(object)
  try {
    if (Array.isArray(object)) {
      const items: string[] = []
      for (let i = 0; i < object.length; i++) {
        items.push(write(object[i], stack) ?? 'null')
      }
      return `[${items.join(',')}]`
    }
    const members: string[] = []
    for (const key of Object.keys(object)) {
      const member = write((object as Record<string, unknown>)[key], stack)
      if (member !== undefined) {
        members.push(`${writeString(key)}:${member}`)
      }
    }
    return `{${members.join(',')}}`
  } finally {
    stack.pop()
  }
}

/**
 * Serializes a value to JSON. A bigint is written as an unquoted integer token after a signed 64-bit
 * range check. A number that is an integer outside the safe range throws instead of being rounded.
 * An undefined member is omitted. A function, symbol or cycle throws.
 */
export function stringifyJson(value: unknown): string {
  const text = write(value, [])
  if (text === undefined) {
    throw new TypeError('stringifyJson: undefined has no JSON representation')
  }
  return text
}
