import { isSafeViewId } from './views.js'
import type { ConsoleIntent, ConsoleRouteLimits } from './types.js'

const SEGMENT = /^[A-Za-z0-9._~-]+$/
const PARAM_KEY = /^[a-z][A-Za-z0-9_-]{0,31}$/
// Navigation state must never carry cursors, credentials, payloads or drafts.
const SENSITIVE_KEY = /(cursor|token|secret|password|passwd|credential|payload|authorization|bearer|draft|session|idempotency|body|cookie)/i
const CONTROL = /[\u0000-\u001f\u007f]/
const MAX_PARAMS = 16
const MAX_VALUE = 256

function bound(value: number | undefined, maximum: number): number {
  return value !== undefined && Number.isInteger(value) && value >= 0 ? Math.min(value, maximum) : maximum
}

export type Params = Readonly<Record<string, string>>

/**
 * Normalises a delegated prefix. `''` is the site root, `undefined` means invalid
 * (so the console falls back to host routing rather than guessing).
 */
export function normalizeBasePath(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  if (raw === '/') return ''
  if (!raw.startsWith('/')) return undefined
  const trimmed = raw.endsWith('/') ? raw.slice(0, -1) : raw
  const segments = trimmed.slice(1).split('/')
  for (const segment of segments) {
    if (!SEGMENT.test(segment) || segment === '.' || segment === '..') return undefined
  }
  return trimmed
}

export function viewPath(base: string, id: string): string {
  return `${base}/${encodeURIComponent(id)}`
}

export type ParsedLocation =
  | { readonly inside: false }
  | { readonly inside: true; readonly view: string | undefined; readonly invalid: boolean }

/** Reads the view id from a pathname under `base`. Extra or malformed segments are invalid. */
export function parseLocation(base: string, pathname: string): ParsedLocation {
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return { inside: false }
  const rest = pathname.slice(base.length).split('/').filter((part) => part !== '')
  if (rest.length === 0) return { inside: true, view: undefined, invalid: false }
  if (rest.length > 1) return { inside: true, view: undefined, invalid: true }
  let id: string
  try {
    id = decodeURIComponent(rest[0] ?? '')
  } catch {
    return { inside: true, view: undefined, invalid: true }
  }
  return isSafeViewId(id) ? { inside: true, view: id, invalid: false } : { inside: true, view: undefined, invalid: true }
}

/** Keeps only allowlisted, bounded, non-sensitive string parameters. */
export function sanitizeParams(raw: unknown, limits?: ConsoleRouteLimits): Params {
  const maxParams = bound(limits?.maxParams, MAX_PARAMS)
  const maxValueLength = bound(limits?.maxValueLength, MAX_VALUE)
  const result: Record<string, string> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result
  const entries = Object.entries(raw as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  for (const [key, value] of entries) {
    if (Object.keys(result).length >= maxParams) break
    if (!PARAM_KEY.test(key) || SENSITIVE_KEY.test(key)) continue
    if (typeof value !== 'string' || value === '' || value.length > maxValueLength || CONTROL.test(value)) continue
    result[key] = value
  }
  return result
}

export function paramsToSearch(params: Params): string {
  const search = new URLSearchParams()
  for (const key of Object.keys(params).sort()) search.set(key, params[key] as string)
  const text = search.toString()
  return text === '' ? '' : `?${text}`
}

export function searchToParams(search: string, limits?: ConsoleRouteLimits): Params {
  const raw: Record<string, string> = {}
  for (const [key, value] of new URLSearchParams(search)) {
    if (!(key in raw)) raw[key] = value
  }
  return sanitizeParams(raw, limits)
}

export function paramsEqual(a: Params, b: Params): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key])
}

/** Only same-origin paths and fragments become real links. */
export function safeHref(href: unknown): string | undefined {
  if (typeof href !== 'string') return undefined
  if (/^\/(?![/\\])[^\s\\]*$/.test(href) || /^#[^\s]*$/.test(href)) return href
  return undefined
}

const EVENT_NAME = /^[a-z][a-z0-9-]{0,63}$/

export function validateIntents(raw: unknown): ConsoleIntent[] {
  if (!Array.isArray(raw)) return []
  const result: ConsoleIntent[] = []
  for (const candidate of raw as unknown[]) {
    const intent = candidate as Partial<ConsoleIntent> | null
    if (!intent || typeof intent !== 'object') continue
    if (typeof intent.event !== 'string' || !EVENT_NAME.test(intent.event)) continue
    if (!isSafeViewId(intent.view) || typeof intent.param !== 'string' || !PARAM_KEY.test(intent.param) || SENSITIVE_KEY.test(intent.param)) continue
    if (intent.detail !== undefined && (typeof intent.detail !== 'string' || intent.detail === '')) continue
    result.push({ event: intent.event, view: intent.view, param: intent.param, ...(intent.detail === undefined ? {} : { detail: intent.detail }) })
  }
  return result
}

/** The destination for an application event, or undefined when it must be ignored. */
export function intentTarget(
  intent: ConsoleIntent,
  detail: unknown,
  permittedIds: ReadonlySet<string>,
  limits?: ConsoleRouteLimits
): { view: string; params: Params } | undefined {
  if (!permittedIds.has(intent.view) || !detail || typeof detail !== 'object') return undefined
  const value = (detail as Record<string, unknown>)[intent.detail ?? intent.param]
  const text = typeof value === 'string' ? value : typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : undefined
  if (text === undefined) return undefined
  const params = sanitizeParams({ [intent.param]: text }, limits)
  return Object.keys(params).length === 0 ? undefined : { view: intent.view, params }
}
