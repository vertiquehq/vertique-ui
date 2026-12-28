// Translates typed field problems into localized prose. The message is chosen by the problem type and
// checked arguments only. Server `detail`, exception text and arbitrary strings never reach the page.

import type { FormatMessage } from '@vertique/ui-core'
import type { UnsupportedReason } from './schema-compile.js'
import { formsMessages } from './messages.js'

export interface MessageProblem {
  readonly type?: string
  readonly args?: Readonly<Record<string, unknown>>
}

export interface MessageEnv {
  readonly formatMessage: FormatMessage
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
  const { formatMessage } = env
  const args = problem.args ?? {}
  switch (problem.type) {
    case 'required':
      return formatMessage(formsMessages.errorRequired)
    case 'minimum':
    case 'maximum': {
      const value = shown(env, args.value)
      const inclusive = args.inclusive === true ? true : args.inclusive === false ? false : undefined
      if (value === undefined || inclusive === undefined) {
        return formatMessage(formsMessages.errorRange)
      }
      if (problem.type === 'minimum') {
        return inclusive
          ? formatMessage(formsMessages.errorMinimumInclusive, { value })
          : formatMessage(formsMessages.errorMinimumExclusive, { value })
      }
      return inclusive
        ? formatMessage(formsMessages.errorMaximumInclusive, { value })
        : formatMessage(formsMessages.errorMaximumExclusive, { value })
    }
    case 'minLength': {
      const value = count(args.value)
      return value === undefined
        ? formatMessage(formsMessages.errorLength)
        : formatMessage(formsMessages.errorMinLength, { value })
    }
    case 'maxLength': {
      const value = count(args.value)
      return value === undefined
        ? formatMessage(formsMessages.errorLength)
        : formatMessage(formsMessages.errorMaxLength, { value })
    }
    case 'minItems': {
      const value = count(args.value)
      return value === undefined
        ? formatMessage(formsMessages.errorItems)
        : formatMessage(formsMessages.errorMinItems, { value })
    }
    case 'maxItems': {
      const value = count(args.value)
      return value === undefined
        ? formatMessage(formsMessages.errorItems)
        : formatMessage(formsMessages.errorMaxItems, { value })
    }
    case 'uniqueItems':
      return formatMessage(formsMessages.errorUniqueItems)
    case 'pattern':
      return formatMessage(formsMessages.errorPattern)
    case 'format': {
      const format = typeof args.format === 'string' && FORMATS.has(args.format) ? args.format : undefined
      switch (format) {
        case 'date':
          return formatMessage(formsMessages.errorFormatDate)
        case 'date-time':
          return formatMessage(formsMessages.errorFormatDateTime)
        case 'decimal':
          return formatMessage(formsMessages.errorFormatDecimal)
        case 'email':
          return formatMessage(formsMessages.errorFormatEmail)
        case 'uri':
          return formatMessage(formsMessages.errorFormatUri)
        case 'uuid':
          return formatMessage(formsMessages.errorFormatUuid)
        default:
          return formatMessage(formsMessages.errorFormat)
      }
    }
    case 'enum':
      return formatMessage(formsMessages.errorEnum)
    case 'type': {
      const expected = typeof args.expected === 'string' && EXPECTED.has(args.expected) ? args.expected : undefined
      switch (expected) {
        case 'string':
          return formatMessage(formsMessages.errorTypeString)
        case 'number':
          return formatMessage(formsMessages.errorTypeNumber)
        case 'integer':
          return formatMessage(formsMessages.errorTypeInteger)
        case 'boolean':
          return formatMessage(formsMessages.errorTypeBoolean)
        case 'array':
          return formatMessage(formsMessages.errorTypeArray)
        case 'object':
          return formatMessage(formsMessages.errorTypeObject)
        default:
          return formatMessage(formsMessages.errorInvalid)
      }
    }
    case 'notANumber':
      return formatMessage(formsMessages.errorNotANumber)
    case 'ambiguousNumber':
      return formatMessage(formsMessages.errorAmbiguousNumber)
    case 'notInteger':
      return formatMessage(formsMessages.errorNotInteger)
    case 'unsafeNumber':
      return formatMessage(formsMessages.errorUnsafeNumber)
    case 'unsupported':
      return formatMessage(formsMessages.errorUnsupported)
    default:
      return formatMessage(formsMessages.errorInvalid)
  }
}

export function describeReason(formatMessage: FormatMessage, reason: UnsupportedReason): string {
  switch (reason) {
    case 'tooLarge':
      return formatMessage(formsMessages.unsupportedTooLarge)
    case 'dialect':
      return formatMessage(formsMessages.unsupportedDialect)
    case 'root':
      return formatMessage(formsMessages.unsupportedRoot)
    case 'remoteRef':
      return formatMessage(formsMessages.unsupportedRemoteRef)
    case 'unresolvedRef':
      return formatMessage(formsMessages.unsupportedUnresolvedRef)
    case 'cycle':
      return formatMessage(formsMessages.unsupportedCycle)
    case 'refHops':
      return formatMessage(formsMessages.unsupportedRefHops)
    case 'union':
      return formatMessage(formsMessages.unsupportedUnion)
    case 'keyword':
      return formatMessage(formsMessages.unsupportedKeyword)
    case 'type':
      return formatMessage(formsMessages.unsupportedType)
    case 'freeform':
      return formatMessage(formsMessages.unsupportedFreeform)
    case 'depth':
      return formatMessage(formsMessages.unsupportedDepth)
    case 'conflict':
      return formatMessage(formsMessages.unsupportedConflict)
    case 'numeric':
      return formatMessage(formsMessages.unsupportedNumeric)
    case 'falseSchema':
      return formatMessage(formsMessages.unsupportedFalseSchema)
    case 'pattern':
      return formatMessage(formsMessages.unsupportedPattern)
    case 'enum':
      return formatMessage(formsMessages.unsupportedEnum)
    case 'limit':
      return formatMessage(formsMessages.unsupportedLimit)
  }
}
