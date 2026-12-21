// RFC 9457 problem decoding. DOM-free. Only allowlisted, bounded, structurally valid members survive;
// server prose (title, detail, entry detail) is never carried, because it must not be displayed.

import { parseJson } from './wire-json.js'

export interface FieldIssue {
  location?: string
  pointer?: string
  parameter?: string
  type?: string
  args?: Record<string, unknown>
}

export interface Problem {
  /** HTTP status of the response (0 for a refusal produced before any request was sent). */
  status: number
  code?: string
  currentState?: string
  cause?: string
  errors?: readonly FieldIssue[]
}

const CODE = /^[A-Z][A-Z0-9_]{0,95}$/
const TOKEN = /^[A-Za-z0-9_.:/-]{1,128}$/
const KIND = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/
const LOCATION = /^[a-z][a-z0-9_-]{0,31}$/
const ARG_NAME = /^[A-Za-z][A-Za-z0-9_]{0,31}$/
const MAX_ISSUES = 100
const MAX_ARGS = 16
const MAX_TEXT = 256
const MAX_POINTER = 1024

function plain(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasControl(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x20 || c === 0x7f) {
      return true
    }
  }
  return false
}

function validPointer(text: string): boolean {
  if (text.length > MAX_POINTER) {
    return false
  }
  if (text.length === 0) {
    return true // the document root
  }
  if (text.charCodeAt(0) !== 0x2f || hasControl(text)) {
    return false
  }
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 0x7e) {
      const next = text.charCodeAt(i + 1)
      if (next !== 0x30 && next !== 0x31) {
        return false
      }
    }
  }
  return true
}

function safeArgs(value: unknown): Record<string, unknown> | undefined {
  if (!plain(value)) {
    return undefined
  }
  const result: Record<string, unknown> = {}
  let count = 0
  for (const key of Object.keys(value)) {
    if (count >= MAX_ARGS) {
      break
    }
    if (!ARG_NAME.test(key)) {
      continue
    }
    const arg = value[key]
    if (typeof arg === 'string') {
      if (arg.length <= MAX_TEXT && !hasControl(arg)) {
        result[key] = arg
        count++
      }
    } else if (typeof arg === 'number') {
      if (Number.isFinite(arg)) {
        result[key] = arg
        count++
      }
    } else if (typeof arg === 'boolean') {
      result[key] = arg
      count++
    }
  }
  return result
}

function issue(raw: unknown): FieldIssue | undefined {
  if (!plain(raw)) {
    return undefined
  }
  const result: FieldIssue = {}
  const { location, pointer, parameter, type, args } = raw
  if (typeof location === 'string' && LOCATION.test(location)) {
    result.location = location
  }
  if (typeof pointer === 'string' && validPointer(pointer)) {
    result.pointer = pointer
  }
  if (typeof parameter === 'string' && parameter.length > 0 && parameter.length <= MAX_TEXT
    && !hasControl(parameter)) {
    result.parameter = parameter
  }
  if (typeof type === 'string' && KIND.test(type)) {
    result.type = type
  }
  const checked = safeArgs(args)
  if (checked !== undefined) {
    result.args = checked
  }
  return result
}

function isProblemMedia(contentType: string | undefined): boolean | undefined {
  if (contentType === undefined || contentType.length === 0) {
    return undefined
  }
  const media = contentType.split(';', 1)[0]!.trim().toLowerCase()
  return media === 'application/problem+json' || media === 'application/json'
}

/** True when a content type names JSON (application/json or a +json suffix). */
export function isJsonMedia(contentType: string | undefined): boolean {
  if (contentType === undefined) {
    return false
  }
  const media = contentType.split(';', 1)[0]!.trim().toLowerCase()
  return media === 'application/json' || (media.startsWith('application/') && media.endsWith('+json'))
}

/**
 * Decodes an error response body. Never throws: a body that is not a problem document, or that has an
 * unexpected media type, yields only the HTTP status. The status always comes from the response, never
 * from the body, and `reasonCode` and server prose are never read.
 */
export function decodeProblem(status: number, text: string, contentType?: string): Problem {
  const problem: Problem = { status }
  if (isProblemMedia(contentType) === false || text.length === 0) {
    return problem
  }
  let body: unknown
  try {
    body = parseJson(text)
  } catch {
    return problem
  }
  if (!plain(body)) {
    return problem
  }
  const { code, currentState, cause, errors } = body
  if (typeof code === 'string' && CODE.test(code)) {
    problem.code = code
  }
  if (typeof currentState === 'string' && TOKEN.test(currentState)) {
    problem.currentState = currentState
  }
  if (typeof cause === 'string' && TOKEN.test(cause)) {
    problem.cause = cause
  }
  if (Array.isArray(errors)) {
    const issues: FieldIssue[] = []
    for (const entry of errors) {
      if (issues.length >= MAX_ISSUES) {
        break
      }
      const decoded = issue(entry)
      if (decoded !== undefined) {
        issues.push(decoded)
      }
    }
    problem.errors = issues
  }
  return problem
}
