// A small, safe subset of ICU MessageFormat: {name}, {name, number}, {name, plural, ...},
// {name, selectordinal, ...} and {name, select, ...}. Messages are parsed into a tree, never compiled to
// code, and every result is plain text.

export type MessageArgs = Readonly<Record<string, string | number>>

type Node =
  | { t: 'text'; value: string }
  | { t: 'arg'; name: string }
  | { t: 'number'; name: string }
  | { t: 'pound' }
  | { t: 'plural'; name: string; offset: number; ordinal: boolean; branches: Map<string, Node[]> }
  | { t: 'select'; name: string; branches: Map<string, Node[]> }

export class MessageSyntaxError extends Error {}
export class MissingArgumentError extends Error {
  constructor(readonly argument: string) {
    super(`missing or unusable argument "${argument}"`)
  }
}

const MAX_LENGTH = 4096
const MAX_DEPTH = 6
const MAX_BRANCHES = 32
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/
const SELECTOR = /^=?[A-Za-z0-9_-]{1,32}$/
const CATEGORIES = new Set(['zero', 'one', 'two', 'few', 'many', 'other'])

class Parser {
  private pos = 0

  constructor(private readonly source: string) {}

  parse(): Node[] {
    const nodes = this.sequence(0, false)
    if (this.pos < this.source.length) {
      throw new MessageSyntaxError('unbalanced closing brace')
    }
    return nodes
  }

  private sequence(depth: number, inPlural: boolean): Node[] {
    if (depth > MAX_DEPTH) {
      throw new MessageSyntaxError('nesting too deep')
    }
    const nodes: Node[] = []
    let text = ''
    const flush = (): void => {
      if (text.length > 0) {
        nodes.push({ t: 'text', value: text })
        text = ''
      }
    }
    const source = this.source
    while (this.pos < source.length) {
      const c = source[this.pos]!
      if (c === '}') {
        break
      }
      if (c === '{') {
        flush()
        nodes.push(this.argument(depth))
      } else if (c === '#' && inPlural) {
        flush()
        nodes.push({ t: 'pound' })
        this.pos++
      } else if (c === "'") {
        const next = source[this.pos + 1]
        if (next === "'") {
          text += "'"
          this.pos += 2
        } else if (next === '{' || next === '}' || (inPlural && next === '#')) {
          this.pos++
          for (;;) {
            if (this.pos >= source.length) {
              throw new MessageSyntaxError('unterminated quote')
            }
            const q = source[this.pos]!
            if (q === "'") {
              if (source[this.pos + 1] === "'") {
                text += "'"
                this.pos += 2
                continue
              }
              this.pos++
              break
            }
            text += q
            this.pos++
          }
        } else {
          text += c
          this.pos++
        }
      } else {
        text += c
        this.pos++
      }
    }
    flush()
    return nodes
  }

  private skipSpace(): void {
    while (this.pos < this.source.length && /\s/.test(this.source[this.pos]!)) {
      this.pos++
    }
  }

  private word(pattern: RegExp, what: string): string {
    this.skipSpace()
    const begin = this.pos
    while (this.pos < this.source.length && /[A-Za-z0-9_=.-]/.test(this.source[this.pos]!)) {
      this.pos++
    }
    const word = this.source.slice(begin, this.pos)
    if (!pattern.test(word)) {
      throw new MessageSyntaxError(`invalid ${what}`)
    }
    return word
  }

  private argument(depth: number): Node {
    this.pos++ // {
    const name = this.word(NAME, 'argument name')
    this.skipSpace()
    if (this.source[this.pos] === '}') {
      this.pos++
      return { t: 'arg', name }
    }
    if (this.source[this.pos] !== ',') {
      throw new MessageSyntaxError('expected a comma')
    }
    this.pos++
    const kind = this.word(/^[a-z]+$/, 'argument type')
    this.skipSpace()
    if (kind === 'number') {
      if (this.source[this.pos] !== '}') {
        throw new MessageSyntaxError('number takes no style')
      }
      this.pos++
      return { t: 'number', name }
    }
    if (kind !== 'plural' && kind !== 'selectordinal' && kind !== 'select') {
      throw new MessageSyntaxError('unsupported argument type')
    }
    if (this.source[this.pos] !== ',') {
      throw new MessageSyntaxError('expected a comma')
    }
    this.pos++
    let offset = 0
    this.skipSpace()
    if (kind !== 'select' && this.source.startsWith('offset:', this.pos)) {
      this.pos += 'offset:'.length
      const digits = this.word(/^[0-9]{1,6}$/, 'offset')
      offset = Number(digits)
    }
    const branches = new Map<string, Node[]>()
    for (;;) {
      this.skipSpace()
      if (this.source[this.pos] === '}') {
        this.pos++
        break
      }
      const selector = this.word(SELECTOR, 'selector')
      if (kind === 'select' ? selector.startsWith('=') : !(selector.startsWith('=') || CATEGORIES.has(selector))) {
        throw new MessageSyntaxError('invalid selector')
      }
      if (selector.startsWith('=') && !/^=[0-9]{1,15}$/.test(selector)) {
        throw new MessageSyntaxError('invalid exact selector')
      }
      this.skipSpace()
      if (this.source[this.pos] !== '{') {
        throw new MessageSyntaxError('expected a branch')
      }
      this.pos++
      const body = this.sequence(depth + 1, kind !== 'select')
      if (this.source[this.pos] !== '}') {
        throw new MessageSyntaxError('unterminated branch')
      }
      this.pos++
      if (branches.has(selector) || branches.size >= MAX_BRANCHES) {
        throw new MessageSyntaxError('duplicate or too many branches')
      }
      branches.set(selector, body)
    }
    if (!branches.has('other')) {
      throw new MessageSyntaxError('missing "other" branch')
    }
    return kind === 'select'
      ? { t: 'select', name, branches }
      : { t: 'plural', name, offset, ordinal: kind === 'selectordinal', branches }
  }
}

const cache = new Map<string, Node[] | MessageSyntaxError>()
const CACHE_LIMIT = 4000

function compile(message: string): Node[] {
  const cached = cache.get(message)
  if (cached !== undefined) {
    if (cached instanceof MessageSyntaxError) {
      throw cached
    }
    return cached
  }
  let result: Node[] | MessageSyntaxError
  if (message.length > MAX_LENGTH) {
    result = new MessageSyntaxError('message too long')
  } else {
    try {
      result = new Parser(message).parse()
    } catch (error) {
      result = error instanceof MessageSyntaxError ? error : new MessageSyntaxError('invalid message')
    }
  }
  if (cache.size >= CACHE_LIMIT) {
    cache.clear()
  }
  cache.set(message, result)
  if (result instanceof MessageSyntaxError) {
    throw result
  }
  return result
}

/** Throws MessageSyntaxError when the message is not valid in the supported subset. */
export function validateMessage(message: string): void {
  compile(message)
}

export interface FormatEnvironment {
  /** Language of the message, selects the plural rules. */
  language: string
  number(value: number): string
  /** Missing arguments render as an empty string instead of throwing (bundled source text only). */
  lenient: boolean
}

const pluralRules = new Map<string, Intl.PluralRules>()

function rules(language: string, ordinal: boolean): Intl.PluralRules {
  const id = `${ordinal ? 'o' : 'c'}:${language}`
  let found = pluralRules.get(id)
  if (found === undefined) {
    try {
      found = new Intl.PluralRules(language, { type: ordinal ? 'ordinal' : 'cardinal' })
    } catch {
      found = new Intl.PluralRules('en', { type: ordinal ? 'ordinal' : 'cardinal' })
    }
    pluralRules.set(id, found)
  }
  return found
}

function numeric(value: string | number | undefined): number | undefined {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }
  if (typeof value === 'string' && /^-?(?:0|[1-9][0-9]{0,14})(?:\.[0-9]{1,15})?$/.test(value)) {
    return Number(value)
  }
  return undefined
}

function render(
  nodes: readonly Node[], args: MessageArgs, env: FormatEnvironment, pound: number | undefined
): string {
  let out = ''
  for (const node of nodes) {
    switch (node.t) {
      case 'text':
        out += node.value
        break
      case 'pound':
        out += pound === undefined ? '#' : env.number(pound)
        break
      case 'arg': {
        const value = Object.prototype.hasOwnProperty.call(args, node.name) ? args[node.name] : undefined
        if (typeof value === 'string') {
          out += value
        } else if (typeof value === 'number' && Number.isFinite(value)) {
          out += env.number(value)
        } else if (!env.lenient) {
          throw new MissingArgumentError(node.name)
        }
        break
      }
      case 'number': {
        const value = numeric(Object.prototype.hasOwnProperty.call(args, node.name) ? args[node.name] : undefined)
        if (value !== undefined) {
          out += env.number(value)
        } else if (!env.lenient) {
          throw new MissingArgumentError(node.name)
        }
        break
      }
      case 'plural': {
        const value = numeric(Object.prototype.hasOwnProperty.call(args, node.name) ? args[node.name] : undefined)
        if (value === undefined) {
          if (!env.lenient) {
            throw new MissingArgumentError(node.name)
          }
          out += render(node.branches.get('other')!, args, env, undefined)
          break
        }
        const adjusted = value - node.offset
        const branch = node.branches.get(`=${value}`)
          ?? node.branches.get(rules(env.language, node.ordinal).select(adjusted))
          ?? node.branches.get('other')!
        out += render(branch, args, env, adjusted)
        break
      }
      case 'select': {
        const raw = Object.prototype.hasOwnProperty.call(args, node.name) ? args[node.name] : undefined
        if (raw === undefined && !env.lenient) {
          throw new MissingArgumentError(node.name)
        }
        const key = raw === undefined ? 'other' : String(raw)
        out += render(node.branches.get(key) ?? node.branches.get('other')!, args, env, pound)
        break
      }
    }
  }
  return out
}

/**
 * Formats a message. Throws MessageSyntaxError for a malformed message and MissingArgumentError for a
 * placeholder without a usable argument (unless the environment is lenient).
 */
export function formatMessage(message: string, args: MessageArgs, env: FormatEnvironment): string {
  return render(compile(message), args, env, undefined)
}
