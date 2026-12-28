import { describe, expect, it, vi } from 'vitest'
import { createTransport } from '../../main/ts/transport.js'
import type { RawRequest, RawResponse } from '../../main/ts/transport.js'

const GET: RawRequest = { operation: 'orders.read', method: 'GET', path: '/orders/42' }
const POST: RawRequest = { operation: 'orders.submit', method: 'POST', path: '/orders/42/submit', body: '{"a":1}' }

function respond(response: RawResponse) {
  return vi.fn(async (_request: RawRequest) => response)
}

function problem(status: number, body: unknown, contentType = 'application/problem+json'): RawResponse {
  return { status, text: JSON.stringify(body), contentType }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('read', () => {
  it('returns parsed data with exact large integers', async () => {
    const handler = respond({ status: 200, text: '{"id":9007199254740993,"n":3}', contentType: 'application/json' })
    const result = await createTransport(handler).read<{ id: string; n: number }>(GET)
    expect(result).toEqual({ kind: 'ok', data: { id: '9007199254740993', n: 3 } })
  })

  it('passes a validated copy with default headers and no way to inject credentials', async () => {
    const handler = respond({ status: 204, text: '' })
    const original = { ...GET, headers: { 'X-Trace': 'abc' } }
    const result = await createTransport(handler).read(original)
    expect(result).toEqual({ kind: 'ok', data: undefined })
    const sent = handler.mock.calls[0]![0]
    expect(sent).not.toBe(original)
    expect(sent.headers).toEqual({ 'x-trace': 'abc', accept: 'application/json, application/problem+json' })
    expect(Object.isFrozen(sent.headers)).toBe(true)
    expect(sent.path).toBe(GET.path)
  })

  it.each([
    ['authorization', 'Bearer x'], ['Cookie', 'a=b'], ['Host', 'evil'], ['content-length', '1'],
    ['x\r\nInjected', 'v'], ['x-ok', 'a\r\nInjected: 1'], ['x-ok', 'a\u0000']
  ])('refuses header %j without calling the host', async (name, value) => {
    const handler = respond({ status: 200, text: '{}' })
    const result = await createTransport(handler).read({ ...GET, headers: { [name]: value } })
    expect(result).toEqual({ kind: 'failed', reason: 'invalid' })
    expect(handler).not.toHaveBeenCalled()
  })

  it('refuses duplicate headers differing only by case', async () => {
    const handler = respond({ status: 200, text: '{}' })
    const result = await createTransport(handler).read({ ...GET, headers: { 'X-A': '1', 'x-a': '2' } })
    expect(result).toEqual({ kind: 'failed', reason: 'invalid' })
    expect(handler).not.toHaveBeenCalled()
  })

  it.each([
    ['absolute URL', { path: 'https://evil.example/x' }],
    ['protocol relative', { path: '//evil.example/x' }],
    ['traversal', { path: '/a/../admin' }],
    ['encoded traversal', { path: '/a/%2e%2e/admin' }],
    ['fragment', { path: '/a#x' }],
    ['GET with body', { body: '{}' }],
    ['unknown method', { method: 'DELETE' as 'GET' }],
    ['bad operation', { operation: 'a b' }],
    ['non-text body', { method: 'POST' as const, body: 5 as unknown as string }]
  ])('refuses an invalid request: %s', async (_name, patch) => {
    const handler = respond({ status: 200, text: '{}' })
    const result = await createTransport(handler).read({ ...GET, ...patch } as RawRequest)
    expect(result).toEqual({ kind: 'failed', reason: 'invalid' })
    expect(handler).not.toHaveBeenCalled()
  })

  it('refuses an oversized request body', async () => {
    const handler = respond({ status: 200, text: '{}' })
    const result = await createTransport(handler, { maxRequestChars: 4 }).read({ ...POST, body: '12345' })
    expect(result).toEqual({ kind: 'failed', reason: 'invalid' })
  })

  it('classifies problems with code, state, cause and structured errors', async () => {
    const handler = respond(problem(409, {
      type: 'about:blank', status: 200, code: 'ORDER_STATE_CONFLICT', currentState: 'PENDING',
      detail: 'secret engine text', reasonCode: 'LEAK', title: 'Conflict'
    }))
    const result = await createTransport(handler).read(GET)
    expect(result).toEqual({
      kind: 'problem', problem: { status: 409, code: 'ORDER_STATE_CONFLICT', currentState: 'PENDING' }
    })
    expect(JSON.stringify(result)).not.toContain('secret')
    expect(JSON.stringify(result)).not.toContain('LEAK')
  })

  it('keeps structured validation entries in order with safe arguments only', async () => {
    const handler = respond(problem(400, {
      code: 'VALIDATION_FAILED',
      errors: [
        { location: 'body', pointer: '/age', type: 'minimum', args: { value: 18, inclusive: true, '<x>': 1, nested: { a: 1 } }, detail: 'must be at least 18' },
        { location: 'query', parameter: 'email', type: 'format', args: { format: 'email' } },
        { pointer: '' },
        { pointer: 'no-slash', parameter: 'x\u0000y', type: 'bad type!' },
        'junk',
        { pointer: '/a~2b' }
      ]
    }))
    const result = await createTransport(handler).read(GET)
    expect(result).toEqual({
      kind: 'problem',
      problem: {
        status: 400,
        code: 'VALIDATION_FAILED',
        errors: [
          { location: 'body', pointer: '/age', type: 'minimum', args: { value: 18, inclusive: true } },
          { location: 'query', parameter: 'email', type: 'format', args: { format: 'email' } },
          { pointer: '' },
          {},
          {}
        ]
      }
    })
  })

  it('treats an uncoded 400 and a malformed, non-JSON or wrong-media problem as status only', async () => {
    for (const response of [
      { status: 400, text: '', contentType: 'application/problem+json' },
      { status: 400, text: 'not json', contentType: 'application/problem+json' },
      { status: 502, text: '<html>Bad gateway</html>', contentType: 'text/html' },
      { status: 400, text: '{"code":"VALIDATION_FAILED"}', contentType: 'text/plain' },
      { status: 400, text: '[1,2]', contentType: 'application/problem+json' }
    ]) {
      const result = await createTransport(respond(response)).read(GET)
      expect(result).toEqual({ kind: 'problem', problem: { status: response.status } })
    }
  })

  it('drops codes that are not a single well-formed string', async () => {
    for (const code of [['A'], { a: 1 }, 'lowercase', 'HAS SPACE', 'X'.repeat(200), 5]) {
      const result = await createTransport(respond(problem(409, { code }))).read(GET)
      expect(result).toEqual({ kind: 'problem', problem: { status: 409 } })
    }
  })

  it('reports 5xx as a problem, not as a network failure', async () => {
    const result = await createTransport(respond(problem(503, { code: 'REPORT_UNAVAILABLE' }))).read(GET)
    expect(result).toEqual({ kind: 'problem', problem: { status: 503, code: 'REPORT_UNAVAILABLE' } })
  })

  it('fails as invalid for unparsable success bodies, wrong media and out-of-range status', async () => {
    expect(await createTransport(respond({ status: 200, text: '{oops' })).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
    expect(await createTransport(respond({ status: 200, text: '<html></html>', contentType: 'text/html' })).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
    expect(await createTransport(respond({ status: 302, text: '' })).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
    expect(await createTransport(respond({ status: 99, text: '' })).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
    expect(await createTransport(respond({ status: 200.5, text: '' })).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
    expect(await createTransport(respond({ status: 200 } as unknown as RawResponse)).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
    expect(await createTransport(async () => null as unknown as RawResponse).read(GET))
      .toEqual({ kind: 'failed', reason: 'invalid' })
  })

  it('reads the media type from headers when contentType is absent', async () => {
    const result = await createTransport(respond({ status: 200, text: '<x/>', headers: { 'Content-Type': 'text/xml' } })).read(GET)
    expect(result).toEqual({ kind: 'failed', reason: 'invalid' })
  })

  it('enforces the response size limit', async () => {
    const result = await createTransport(respond({ status: 200, text: '[1,2,3]' }), { maxResponseChars: 5 }).read(GET)
    expect(result).toEqual({ kind: 'failed', reason: 'invalid' })
  })

  it('maps handler rejection and synchronous throw to network failure', async () => {
    expect(await createTransport(async () => { throw new Error('offline') }).read(GET))
      .toEqual({ kind: 'failed', reason: 'network' })
    expect(await createTransport(() => { throw new Error('boom') }).read(GET))
      .toEqual({ kind: 'failed', reason: 'network' })
  })

  it('is cancelled before dispatch when the signal is already aborted', async () => {
    const handler = respond({ status: 200, text: '{}' })
    const controller = new AbortController()
    controller.abort()
    const result = await createTransport(handler).read({ ...GET, signal: controller.signal })
    expect(result).toEqual({ kind: 'failed', reason: 'cancelled' })
    expect(handler).not.toHaveBeenCalled()
  })

  it('returns cancelled promptly when aborted in flight, even if the host never settles', async () => {
    const handler = vi.fn(() => new Promise<RawResponse>(() => {}))
    const controller = new AbortController()
    const pending = createTransport(handler).read({ ...GET, signal: controller.signal })
    controller.abort()
    expect(await pending).toEqual({ kind: 'failed', reason: 'cancelled' })
  })

  it('discards a late response after cancellation instead of returning it as an empty page', async () => {
    const gate = deferred<RawResponse>()
    const controller = new AbortController()
    const pending = createTransport(() => gate.promise).read({ ...GET, signal: controller.signal })
    controller.abort()
    gate.resolve({ status: 200, text: '{"items":[]}' })
    expect(await pending).toEqual({ kind: 'failed', reason: 'cancelled' })
  })

  it('honours a plain structural signal that flips after the response', async () => {
    const signal = { aborted: false }
    const result = await createTransport(async () => { signal.aborted = true; return { status: 200, text: '[]' } })
      .read({ ...GET, signal })
    expect(result).toEqual({ kind: 'failed', reason: 'cancelled' })
  })

  it('removes its abort listener after settling', async () => {
    const controller = new AbortController()
    const add = vi.spyOn(controller.signal, 'addEventListener')
    const remove = vi.spyOn(controller.signal, 'removeEventListener')
    await createTransport(respond({ status: 200, text: '1' })).read({ ...GET, signal: controller.signal })
    expect(add).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledTimes(1)
  })
})

describe('write', () => {
  it.each(['accepted', 'applied'] as const)('reports %s for 2xx, including an empty body', async (kind) => {
    const transport = createTransport(respond({ status: 204, text: '' }))
    expect(await transport.write(POST, kind)).toEqual({ kind, data: undefined })
    const withBody = createTransport(respond({ status: 200, text: '{"v":9007199254740993}' }))
    expect(await withBody.write<{ v: string }>(POST, kind)).toEqual({ kind, data: { v: '9007199254740993' } })
  })

  it('sends the body and a JSON content type', async () => {
    const handler = respond({ status: 204, text: '' })
    await createTransport(handler).write(POST, 'accepted')
    const sent = handler.mock.calls[0]![0]
    expect(sent.body).toBe('{"a":1}')
    expect(sent.headers).toMatchObject({ 'content-type': 'application/json' })
    expect(sent.method).toBe('POST')
  })

  it('refuses a known 4xx with its decoded problem and never retries', async () => {
    const handler = respond(problem(409, { code: 'ORDER_ASSIGNMENT_CHANGED' }))
    const result = await createTransport(handler).write(POST, 'accepted')
    expect(result).toEqual({ kind: 'refused', problem: { status: 409, code: 'ORDER_ASSIGNMENT_CHANGED' } })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it.each([400, 401, 403, 404, 409, 412, 413, 422, 429])('refuses status %i', async (status) => {
    const result = await createTransport(respond({ status, text: '' })).write(POST, 'applied')
    expect(result).toEqual({ kind: 'refused', problem: { status } })
  })

  it.each([408, 500, 502, 503, 504])('is unknown for status %i, keeping the problem as evidence', async (status) => {
    const result = await createTransport(respond(problem(status, { code: 'REPORT_UNAVAILABLE' }))).write(POST, 'applied')
    expect(result).toEqual({ kind: 'unknown', problem: { status, code: 'REPORT_UNAVAILABLE' } })
  })

  it.each([100, 301, 302, 304])('is unknown for unexpected status %i', async (status) => {
    expect(await createTransport(respond({ status, text: '' })).write(POST, 'accepted')).toEqual({
      kind: 'unknown', problem: { status }
    })
  })

  it('is unknown when the response is lost or malformed', async () => {
    expect(await createTransport(async () => { throw new Error('reset') }).write(POST, 'accepted'))
      .toEqual({ kind: 'unknown' })
    expect(await createTransport(() => { throw new Error('sync') }).write(POST, 'accepted'))
      .toEqual({ kind: 'unknown' })
    expect(await createTransport(async () => ({ status: 'ok', text: 1 }) as unknown as RawResponse).write(POST, 'accepted'))
      .toEqual({ kind: 'unknown' })
    expect(await createTransport(respond({ status: 200, text: 'x'.repeat(10) }), { maxResponseChars: 5 }).write(POST, 'accepted'))
      .toEqual({ kind: 'unknown' })
  })

  it('is unknown, not accepted, when a 2xx body cannot be read', async () => {
    expect(await createTransport(respond({ status: 200, text: '{oops' })).write(POST, 'applied')).toEqual({ kind: 'unknown' })
    expect(await createTransport(respond({ status: 200, text: '<h1>', contentType: 'text/html' })).write(POST, 'applied'))
      .toEqual({ kind: 'unknown' })
  })

  it('distinguishes cancellation before dispatch from cancellation after possible dispatch', async () => {
    const handler = vi.fn(() => new Promise<RawResponse>(() => {}))
    const before = new AbortController()
    before.abort()
    expect(await createTransport(handler).write({ ...POST, signal: before.signal }, 'accepted'))
      .toEqual({ kind: 'cancelledBeforeDispatch' })
    expect(handler).not.toHaveBeenCalled()

    const during = new AbortController()
    const pending = createTransport(handler).write({ ...POST, signal: during.signal }, 'accepted')
    during.abort()
    expect(await pending).toEqual({ kind: 'unknown' })
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('reports the known outcome when the response was delivered before the abort was observed', async () => {
    const controller = new AbortController()
    const gate = deferred<RawResponse>()
    const pending = createTransport(() => gate.promise).write({ ...POST, signal: controller.signal }, 'accepted')
    gate.resolve({ status: 204, text: '' })
    await Promise.resolve()
    controller.abort()
    expect(await pending).toEqual({ kind: 'accepted', data: undefined })
  })

  it('reports unknown when the abort was observed before the response arrived', async () => {
    const controller = new AbortController()
    const gate = deferred<RawResponse>()
    const pending = createTransport(() => gate.promise).write({ ...POST, signal: controller.signal }, 'accepted')
    controller.abort()
    gate.resolve({ status: 204, text: '' })
    expect(await pending).toEqual({ kind: 'unknown' })
  })

  it('refuses an invalid request as a known client-side refusal without sending anything', async () => {
    const handler = respond({ status: 204, text: '' })
    const result = await createTransport(handler).write({ ...POST, path: '/a/../b' }, 'accepted')
    expect(result).toEqual({ kind: 'refused', problem: { status: 0 } })
    expect(handler).not.toHaveBeenCalled()
    const noCredentials = await createTransport(handler).write({ ...POST, headers: { Authorization: 'x' } }, 'accepted')
    expect(noCredentials).toEqual({ kind: 'refused', problem: { status: 0 } })
  })

  it('rejects an unknown success kind as a programming error', async () => {
    await expect(createTransport(respond({ status: 204, text: '' })).write(POST, 'done' as 'accepted')).rejects.toThrow(TypeError)
  })

  it('makes exactly one attempt per call', async () => {
    const handler = respond({ status: 503, text: '' })
    await createTransport(handler).write(POST, 'applied')
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

describe('representative backend values', () => {
  const codes = [
    'REPORT_BUSY', 'REPORT_NOT_FOUND', 'REPORT_UNAVAILABLE', 'REPORT_PAUSED', 'REPORT_REVISION_CONFLICT',
    'IDEMPOTENCY_KEY_REUSED', 'ORDER_NOT_ELIGIBLE', 'ORDER_NOT_MIGRATABLE', 'ORDER_ATTEMPT_CONFLICT',
    'ORDER_NOT_FOUND', 'ORDER_KEY_IN_USE', 'ORDER_PAYLOAD_TOO_LARGE', 'ORDER_STATE_CONFLICT',
    'ORDER_ASSIGNMENT_CHANGED', 'SCOPE_DENIED', 'VALIDATION_FAILED'
  ]
  it.each(codes)('keeps the code %s', async (code) => {
    const result = await createTransport(respond(problem(409, { code }))).read(GET)
    expect(result).toEqual({ kind: 'problem', problem: { status: 409, code } })
  })

  it.each([
    'ORDER_NOT_ASSIGNED_TO_CALLER', 'QUEUE_NOT_OWNED_BY_CALLER', 'ROLE_NOT_HELD_BY_CALLER', 'CATALOGUE_NOT_VISIBLE_TO_CALLER'
  ])('keeps the eligibility cause %s', async (cause) => {
    const result = await createTransport(respond(problem(403, { code: 'ORDER_NOT_ELIGIBLE', cause }))).read(GET)
    expect(result).toEqual({ kind: 'problem', problem: { status: 403, code: 'ORDER_NOT_ELIGIBLE', cause } })
  })

  it.each(['PENDING', 'PROCESSING', 'SHIPPED', 'REJECTED', 'CANCELLED'])('keeps the order state %s', async (state) => {
    const result = await createTransport(respond(problem(409, { code: 'ORDER_STATE_CONFLICT', currentState: state }))).read(GET)
    expect(result).toMatchObject({ problem: { currentState: state } })
  })

  it.each([
    'orders.read', 'orders.list', 'orders.submit', 'orders.cancel', 'orders.retry', 'orders.reassign',
    'reports.read', 'reports.status', 'reports.pause', 'reports.resume', 'reports.trigger',
    'catalogue.read', 'catalogue.manage', 'catalogue.activate'
  ])('accepts the dotted operation token %s', async (operation) => {
    const handler = respond({ status: 204, text: '' })
    expect(await createTransport(handler).read({ ...GET, operation })).toEqual({ kind: 'ok', data: undefined })
  })

  it('keeps every validation constraint family with checked arguments in order', async () => {
    const errors = [
      { location: 'body', pointer: '/age', type: 'minimum', args: { value: 18, inclusive: true } },
      { location: 'body', pointer: '/n', type: 'maximum', args: { value: '9223372036854775807', inclusive: false } },
      { location: 'body', pointer: '/s', type: 'minLength', args: { value: 2 } },
      { location: 'body', pointer: '/s', type: 'maxLength', args: { value: 9 } },
      { location: 'body', pointer: '/l', type: 'minItems', args: { value: 1 } },
      { location: 'body', pointer: '/l', type: 'maxItems', args: { value: 4 } },
      { location: 'body', pointer: '/r', type: 'required' },
      { location: 'body', pointer: '/p', type: 'pattern', args: { pattern: '^x$' } },
      { location: 'query', parameter: 'email', type: 'format', args: { format: 'email' } },
      { location: 'path', parameter: 'id', type: 'type', args: { expected: 'integer' } },
      { location: 'header', parameter: 'x-a', type: 'size' }
    ]
    const result = await createTransport(respond(problem(400, { code: 'VALIDATION_FAILED', errors }))).read(GET)
    expect(result).toEqual({ kind: 'problem', problem: { status: 400, code: 'VALIDATION_FAILED', errors } })
  })

  it('keeps an exact decimal bound as a string in validation arguments', async () => {
    const text = '{"code":"VALIDATION_FAILED","errors":[{"pointer":"/n","type":"maximum","args":{"value":9007199254740993,"inclusive":true}}]}'
    const result = await createTransport(respond({ status: 400, text, contentType: 'application/problem+json' })).read(GET)
    expect(result).toMatchObject({ problem: { errors: [{ args: { value: '9007199254740993' } }] } })
  })
})

describe('createTransport', () => {
  it('requires a handler and returns an immutable transport', () => {
    expect(() => createTransport(undefined as never)).toThrow(TypeError)
    const transport = createTransport(respond({ status: 204, text: '' }))
    expect(Object.isFrozen(transport)).toBe(true)
  })
})

it.each([401, 403, 404])('preserves HTTP %i with an oversized problem', async status => {
  const transport = createTransport(respond(problem(status, { code: 'LARGE' })), { maxResponseChars: 4 })
  expect(await transport.read(GET)).toEqual({ kind: 'problem', problem: { status } })
  expect(await transport.write(POST, 'accepted')).toEqual({ kind: 'refused', problem: { status } })
})

it.each(['1.00000000000000001', '100000000000000001e-17', '1e-500', '9007199254740993.0'])(
  'refuses a number rounded to an integer %s', async token => {
    const transport = createTransport(respond({ status: 200, text: '{"definitionVersion":' + token + '}' }))
    expect(await transport.read(GET)).toEqual({ kind: 'failed', reason: 'invalid' })
  }
)
