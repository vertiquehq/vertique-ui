// @vertique/ui-core/transport — the shared, DOM-free request contract.
//
// The host supplies authenticated I/O as a RequestHandler. The transport validates the request before
// it leaves, parses the raw response, decodes problems and classifies outcomes conservatively. It owns
// no cache, no retry and no polling, and never resends a write.

import { decodeProblem, isJsonMedia } from './wire-problem.js'
import type { FieldIssue, Problem } from './wire-problem.js'
import { parseJson } from './wire-json.js'
import { unsafePath } from './wire-path.js'

export { decimal, compareDecimal, parseJson, stringifyJson } from './wire-json.js'
export { segment, query } from './wire-path.js'
export type { FieldIssue, Problem } from './wire-problem.js'

/** Structural cancellation signal. A real AbortSignal satisfies it at runtime. */
export type CancelSignal = { readonly aborted: boolean }

export interface RawRequest {
  /** The literal REST action the route requires; a capability hint, never a route. */
  operation: string
  method: 'GET' | 'POST'
  /** Origin-relative path with encoded segments and query, relative to the host's API prefix. */
  path: string
  body?: string
  headers?: Readonly<Record<string, string>>
  signal?: CancelSignal
}

export interface RawResponse {
  status: number
  text: string
  contentType?: string
  headers?: Readonly<Record<string, string>>
}

export type RequestHandler = (request: RawRequest) => Promise<RawResponse>

export interface RequestOptions {
  signal?: CancelSignal
}

export type ReadResult<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'problem'; problem: Problem }
  | { kind: 'failed'; reason: 'cancelled' | 'network' | 'invalid' }

export type WriteResult<T = void> =
  | { kind: 'accepted'; data: T }
  | { kind: 'applied'; data: T }
  | { kind: 'refused'; problem: Problem }
  | { kind: 'unknown'; problem?: Problem }
  | { kind: 'cancelledBeforeDispatch' }

export interface Transport {
  read<T>(request: RawRequest): Promise<ReadResult<T>>
  write<T = void>(request: RawRequest, success: 'accepted' | 'applied'): Promise<WriteResult<T>>
}

export interface TransportOptions {
  /** Largest accepted response text, in UTF-16 code units. Default 8 MiB. */
  maxResponseChars?: number
  /** Largest accepted request body, in UTF-16 code units. Default 2 MiB. */
  maxRequestChars?: number
}

/** Problem status for a request refused before anything was sent. Never an HTTP status. */
export const CLIENT_REQUEST_REFUSED = 0

const DEFAULT_MAX_RESPONSE = 8 * 1024 * 1024
const DEFAULT_MAX_REQUEST = 2 * 1024 * 1024
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
const FORBIDDEN_HEADERS = new Set([
  'authorization', 'proxy-authorization', 'cookie', 'host', 'content-length', 'transfer-encoding',
  'connection', 'origin', 'referer'
])
const OPERATION = /^[A-Za-z0-9_.:-]{1,128}$/

interface Prepared {
  request: RawRequest
}

function hasControl(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x20 || c === 0x7f || c > 0xff) {
      return true
    }
  }
  return false
}

/** Validates and normalizes a request. Returns the copy to send, or the reason it must not be sent. */
function prepare(raw: unknown, maxRequestChars: number): Prepared | string {
  if (typeof raw !== 'object' || raw === null) {
    return 'request must be an object'
  }
  const { operation, method, path, body, headers, signal } = raw as Partial<RawRequest>
  if (typeof operation !== 'string' || !OPERATION.test(operation)) {
    return 'operation must be a token'
  }
  if (method !== 'GET' && method !== 'POST') {
    return 'method must be GET or POST'
  }
  const pathProblem = unsafePath(path)
  if (pathProblem !== undefined) {
    return pathProblem
  }
  if (body !== undefined) {
    if (typeof body !== 'string') {
      return 'body must be text'
    }
    if (method === 'GET') {
      return 'a GET request has no body'
    }
    if (body.length > maxRequestChars) {
      return 'body too large'
    }
  }
  const normalized: Record<string, string> = {}
  if (headers !== undefined) {
    if (typeof headers !== 'object' || headers === null) {
      return 'headers must be an object'
    }
    for (const name of Object.keys(headers)) {
      const value = (headers as Record<string, unknown>)[name]
      const lower = name.toLowerCase()
      if (!HEADER_NAME.test(name) || FORBIDDEN_HEADERS.has(lower)) {
        return `header "${name}" is not allowed`
      }
      if (typeof value !== 'string' || hasControl(value)) {
        return `header "${name}" has an invalid value`
      }
      if (Object.prototype.hasOwnProperty.call(normalized, lower)) {
        return `header "${name}" is duplicated`
      }
      normalized[lower] = value
    }
  }
  if (!Object.prototype.hasOwnProperty.call(normalized, 'accept')) {
    normalized['accept'] = 'application/json, application/problem+json'
  }
  if (body !== undefined && !Object.prototype.hasOwnProperty.call(normalized, 'content-type')) {
    normalized['content-type'] = 'application/json'
  }
  const request: RawRequest = { operation, method, path: path as string, headers: Object.freeze(normalized) }
  if (body !== undefined) {
    request.body = body
  }
  if (signal !== undefined) {
    request.signal = signal
  }
  return { request }
}

type Settled =
  | { type: 'response'; response: RawResponse }
  | { type: 'aborted' }
  | { type: 'error' }

interface Abortable extends CancelSignal {
  addEventListener?: (type: 'abort', listener: () => void, options?: { once: boolean }) => void
  removeEventListener?: (type: 'abort', listener: () => void) => void
}

/** Dispatches the request and races the handler against the cancellation signal. */
function dispatch(handler: RequestHandler, request: RawRequest): Promise<Settled> {
  return new Promise<Settled>((resolve) => {
    const signal = request.signal as Abortable | undefined
    let done = false
    const finish = (settled: Settled): void => {
      if (done) {
        return
      }
      done = true
      signal?.removeEventListener?.('abort', onAbort)
      resolve(settled)
    }
    const onAbort = (): void => finish({ type: 'aborted' })
    if (signal !== undefined && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onAbort, { once: true })
    }
    let pending: Promise<RawResponse>
    try {
      pending = Promise.resolve(handler(request))
    } catch {
      finish({ type: signal?.aborted === true ? 'aborted' : 'error' })
      return
    }
    pending.then(
      (response) => finish({ type: 'response', response }),
      () => finish({ type: signal?.aborted === true ? 'aborted' : 'error' })
    )
  })
}

function header(response: RawResponse, name: string): string | undefined {
  const headers = response.headers
  if (headers === undefined || headers === null || typeof headers !== 'object') {
    return undefined
  }
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name) {
      const value = headers[key]
      return typeof value === 'string' ? value : undefined
    }
  }
  return undefined
}

function mediaType(response: RawResponse): string | undefined {
  if (typeof response.contentType === 'string' && response.contentType.length > 0) {
    return response.contentType
  }
  return header(response, 'content-type')
}

function wellFormed(response: unknown): response is RawResponse {
  if (typeof response !== 'object' || response === null) {
    return false
  }
  const { status, text } = response as Partial<RawResponse>
  return typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599
    && (status >= 400 || typeof text === 'string')
}

/** Parses a success body: an empty body is undefined data; a non-empty body must be declared or default JSON. */
function successData(response: RawResponse): { ok: true; data: unknown } | { ok: false } {
  if (response.text.length === 0) {
    return { ok: true, data: undefined }
  }
  const media = mediaType(response)
  if (media !== undefined && !isJsonMedia(media)) {
    return { ok: false }
  }
  try {
    return { ok: true, data: parseJson(response.text) }
  } catch {
    return { ok: false }
  }
}

function aborted(signal: CancelSignal | undefined): boolean {
  return signal?.aborted === true
}

export function createTransport(request: RequestHandler, options: TransportOptions = {}): Transport {
  if (typeof request !== 'function') {
    throw new TypeError('createTransport: expected a request handler')
  }
  const maxResponseChars = options.maxResponseChars ?? DEFAULT_MAX_RESPONSE
  const maxRequestChars = options.maxRequestChars ?? DEFAULT_MAX_REQUEST

  // The HTTP status remains authoritative even if the body is missing or cannot be inspected.
  function problemFrom(response: RawResponse): Problem {
    if (typeof response.text !== 'string' || response.text.length > maxResponseChars) {
      return { status: response.status }
    }
    return decodeProblem(response.status, response.text, mediaType(response))
  }

  async function read<T>(raw: RawRequest): Promise<ReadResult<T>> {
    const prepared = prepare(raw, maxRequestChars)
    if (typeof prepared === 'string') {
      return { kind: 'failed', reason: 'invalid' }
    }
    if (aborted(prepared.request.signal)) {
      return { kind: 'failed', reason: 'cancelled' }
    }
    const settled = await dispatch(request, prepared.request)
    if (settled.type === 'aborted' || aborted(prepared.request.signal)) {
      // a response that arrives after cancellation is discarded, never an empty page
      return { kind: 'failed', reason: 'cancelled' }
    }
    if (settled.type === 'error') {
      return { kind: 'failed', reason: 'network' }
    }
    const response = settled.response
    if (!wellFormed(response) || (response.status < 400 && response.text.length > maxResponseChars)) {
      return { kind: 'failed', reason: 'invalid' }
    }
    if (response.status >= 200 && response.status < 300) {
      const parsed = successData(response)
      return parsed.ok
        ? { kind: 'ok', data: parsed.data as T }
        : { kind: 'failed', reason: 'invalid' }
    }
    if (response.status >= 400) {
      return { kind: 'problem', problem: problemFrom(response) }
    }
    return { kind: 'failed', reason: 'invalid' }
  }

  async function write<T = void>(
    raw: RawRequest,
    success: 'accepted' | 'applied'
  ): Promise<WriteResult<T>> {
    if (success !== 'accepted' && success !== 'applied') {
      throw new TypeError("write: success must be 'accepted' or 'applied'")
    }
    const prepared = prepare(raw, maxRequestChars)
    if (typeof prepared === 'string') {
      // nothing was sent: a known refusal that carries no HTTP status
      return { kind: 'refused', problem: { status: CLIENT_REQUEST_REFUSED } }
    }
    if (aborted(prepared.request.signal)) {
      return { kind: 'cancelledBeforeDispatch' }
    }
    const settled = await dispatch(request, prepared.request)
    if (settled.type !== 'response') {
      // cancelled or failed after the request may have left: commitment cannot be established
      return { kind: 'unknown' }
    }
    const response = settled.response
    if (!wellFormed(response) || (response.status < 400 && response.text.length > maxResponseChars)) {
      return { kind: 'unknown' }
    }
    const status = response.status
    if (status >= 200 && status < 300) {
      const parsed = successData(response)
      // a recorded command whose body cannot be read is not a confirmed outcome
      return parsed.ok ? { kind: success, data: parsed.data as T } : { kind: 'unknown' }
    }
    const problem = problemFrom(response)
    if (status >= 400 && status < 500 && status !== 408) {
      return { kind: 'refused', problem }
    }
    // 408, any 5xx, and unexpected informational or redirect statuses cannot prove the command was refused
    return { kind: 'unknown', problem }
  }

  return Object.freeze({ read, write })
}
