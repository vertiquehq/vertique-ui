// Translates typed field problems into localized prose. The message is chosen by the problem type and
// checked arguments only. Server `detail`, exception text and arbitrary strings never reach the page.

import type { UnsupportedReason } from './schema-compile.js'

export type Translate = (key: string, english: string, args?: Record<string, string | number>) => string

export interface MessageProblem {
  readonly type?: string
  readonly args?: Readonly<Record<string, unknown>>
}

export interface MessageEnv {
  readonly t: Translate
  /** Formats a number for display. Strings (exact decimals) are shown unchanged. */
  readonly format: (value: number) => string
}

function shown(env: MessageEnv, value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return env.format(value)
  if (typeof value === 'string' && /^-?\d{1,40}(\.\d{1,40})?$/.test(value)) return value
  return undefined
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

const EXPECTED = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array'])
const FORMATS = new Set(['date', 'date-time', 'decimal', 'email', 'uri', 'uuid'])

export function describeProblem(env: MessageEnv, problem: MessageProblem): string {
  const { t } = env
  const args = problem.args ?? {}
  switch (problem.type) {
    case 'required':
      return t('forms.error.required', 'This value is required.')
    case 'minimum':
    case 'maximum': {
      const value = shown(env, args.value)
      const inclusive = args.inclusive === true ? true : args.inclusive === false ? false : undefined
      if (value === undefined || inclusive === undefined) {
        return t('forms.error.range', 'This value is outside the allowed range.')
      }
      if (problem.type === 'minimum') {
        return inclusive
          ? t('forms.error.minimum.inclusive', 'Enter {value} or more.', { value })
          : t('forms.error.minimum.exclusive', 'Enter a value greater than {value}.', { value })
      }
      return inclusive
        ? t('forms.error.maximum.inclusive', 'Enter {value} or less.', { value })
        : t('forms.error.maximum.exclusive', 'Enter a value less than {value}.', { value })
    }
    case 'minLength': {
      const value = count(args.value)
      return value === undefined
        ? t('forms.error.length', 'The text length is not allowed.')
        : t('forms.error.minLength', 'Use at least {value} characters.', { value })
    }
    case 'maxLength': {
      const value = count(args.value)
      return value === undefined
        ? t('forms.error.length', 'The text length is not allowed.')
        : t('forms.error.maxLength', 'Use at most {value} characters.', { value })
    }
    case 'minItems': {
      const value = count(args.value)
      return value === undefined
        ? t('forms.error.items', 'The number of items is not allowed.')
        : t('forms.error.minItems', 'Add at least {value} items.', { value })
    }
    case 'maxItems': {
      const value = count(args.value)
      return value === undefined
        ? t('forms.error.items', 'The number of items is not allowed.')
        : t('forms.error.maxItems', 'Use at most {value} items.', { value })
    }
    case 'uniqueItems':
      return t('forms.error.uniqueItems', 'Each item must be different.')
    case 'pattern':
      return t('forms.error.pattern', 'The value does not match the required form.')
    case 'format': {
      const format = typeof args.format === 'string' && FORMATS.has(args.format) ? args.format : undefined
      switch (format) {
        case 'date':
          return t('forms.error.format.date', 'Enter a date as year-month-day, for example 2026-12-31.')
        case 'date-time':
          return t(
            'forms.error.format.dateTime',
            'Enter a date and time with a zone, for example 2026-12-31T09:30:00Z.'
          )
        case 'decimal':
          return t('forms.error.format.decimal', 'Enter a decimal number.')
        case 'email':
          return t('forms.error.format.email', 'Enter a valid email address.')
        case 'uri':
          return t('forms.error.format.uri', 'Enter a valid web address.')
        case 'uuid':
          return t('forms.error.format.uuid', 'Enter a valid identifier.')
        default:
          return t('forms.error.format', 'The value is not in the expected format.')
      }
    }
    case 'enum':
      return t('forms.error.enum', 'Choose one of the listed values.')
    case 'type': {
      const expected = typeof args.expected === 'string' && EXPECTED.has(args.expected) ? args.expected : undefined
      switch (expected) {
        case 'string':
          return t('forms.error.type.string', 'Enter text.')
        case 'number':
          return t('forms.error.type.number', 'Enter a number.')
        case 'integer':
          return t('forms.error.type.integer', 'Enter a whole number.')
        case 'boolean':
          return t('forms.error.type.boolean', 'Choose true or false.')
        case 'array':
          return t('forms.error.type.array', 'Provide a list of values.')
        case 'object':
          return t('forms.error.type.object', 'Provide an object.')
        default:
          return t('forms.error.invalid', 'This value is not valid.')
      }
    }
    case 'notANumber':
      return t('forms.error.notANumber', 'Enter digits with at most one decimal separator.')
    case 'ambiguousNumber':
      return t(
        'forms.error.ambiguousNumber',
        'Use the decimal separator of the current language and no thousands separators.'
      )
    case 'notInteger':
      return t('forms.error.notInteger', 'Enter a whole number without decimals.')
    case 'unsafeNumber':
      return t('forms.error.unsafeNumber', 'This number is too large or too precise to enter exactly here.')
    case 'unsupported':
      return t('forms.error.unsupported', 'This value cannot be edited here.')
    default:
      return t('forms.error.invalid', 'This value is not valid.')
  }
}

export function describeReason(t: Translate, reason: UnsupportedReason): string {
  switch (reason) {
    case 'tooLarge':
      return t('forms.unsupported.tooLarge', 'The description of this input is too large to show safely.')
    case 'dialect':
      return t('forms.unsupported.dialect', 'The description of this input uses an unsupported schema version.')
    case 'root':
      return t('forms.unsupported.root', 'This input is not described as a set of named values.')
    case 'remoteRef':
      return t('forms.unsupported.remoteRef', 'The description refers to an external document, which is never loaded.')
    case 'unresolvedRef':
      return t('forms.unsupported.unresolvedRef', 'The description refers to a definition that does not exist.')
    case 'cycle':
      return t('forms.unsupported.cycle', 'The description repeats itself without end.')
    case 'refHops':
      return t('forms.unsupported.refHops', 'The description chains too many references.')
    case 'union':
      return t('forms.unsupported.union', 'A value can take several different shapes, which cannot be edited generically.')
    case 'keyword':
      return t('forms.unsupported.keyword', 'The description uses a rule that cannot be edited generically.')
    case 'type':
      return t('forms.unsupported.type', 'A value has no usable type.')
    case 'freeform':
      return t('forms.unsupported.freeform', 'A value is a free-form object, which cannot be edited generically.')
    case 'depth':
      return t('forms.unsupported.depth', 'The input is nested too deeply.')
    case 'conflict':
      return t('forms.unsupported.conflict', 'The rules for a value contradict each other.')
    case 'numeric':
      return t('forms.unsupported.numeric', 'A numeric rule cannot be represented exactly.')
    case 'falseSchema':
      return t('forms.unsupported.falseSchema', 'A value is declared as never allowed.')
    case 'pattern':
      return t('forms.unsupported.pattern', 'A pattern rule cannot be checked safely here.')
    case 'enum':
      return t('forms.unsupported.enum', 'A list of allowed values cannot be used.')
    case 'limit':
      return t('forms.unsupported.limit', 'The input has more fields than can be shown safely.')
  }
}
