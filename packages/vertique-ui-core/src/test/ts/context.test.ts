import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUiContext, defineElement, defineView, keyCovers } from '../../main/ts/context.js'
import { createLocaleContext } from '../../main/ts/locale.js'
import type { RawRequest, RawResponse } from '../../main/ts/transport.js'

const GET: RawRequest = { operation: 'orders.read', method: 'GET', path: '/orders/1' }
const POST: RawRequest = { operation: 'orders.submit', method: 'POST', path: '/orders/1/submit', body: '{}' }
const ok = async (): Promise<RawResponse> => ({ status: 204, text: '' })

function make(request: (request: RawRequest) => Promise<RawResponse> = ok, capabilities: Iterable<string> = ['a.read', 'a.write']) {
  return createUiContext({ request, capabilities })
}

describe('capabilities', () => {
  it('matches exact action strings only and an absent permission is false', () => {
    const context = make(ok, ['orders.read'])
    expect(context.can('orders.read')).toBe(true)
    expect(context.can('orders.read ')).toBe(false)
    expect(context.can('ORDERS.READ')).toBe(false)
    expect(context.can('orders')).toBe(false)
    expect(context.can('')).toBe(false)
    expect(context.can(undefined as unknown as string)).toBe(false)
  })

  it('copies the host list so later changes cannot grant access, and ignores non-strings', () => {
    const list = ['a']
    const context = make(ok, list)
    list.push('b')
    expect(context.can('b')).toBe(false)
    expect(make(ok, [1 as unknown as string, '', 'x']).can('x')).toBe(true)
  })

  it('accepts a one-shot iterable', () => {
    function* once() { yield 'g' }
    expect(make(ok, once()).can('g')).toBe(true)
  })

  it('is false for everything after disposal', () => {
    const context = make()
    context.dispose()
    expect(context.can('a.read')).toBe(false)
  })
})

describe('invalidation', () => {
  it('increments the key generation and notifies synchronously after the generation moved', () => {
    const context = make()
    const seen: Array<[string, number]> = []
    context.subscribe((key) => seen.push([key, context.generation(key)]))
    expect(context.generation('task:1')).toBe(0)
    context.invalidate('task:1')
    expect(seen).toEqual([['task:1', 1]])
    expect(context.generation('task:1')).toBe(1)
    expect(context.generation('task:2')).toBe(0)
  })

  it('moves derivative generations when a parent is invalidated, but not the reverse or siblings', () => {
    const context = make()
    const payload = context.generation('task:1:payload')
    context.invalidate('task:1:payload')
    expect(context.generation('task:1')).toBe(0)
    expect(context.generation('task:1:payload')).toBeGreaterThan(payload)
    const before = context.generation('task:1:payload')
    context.invalidate('task:1')
    expect(context.generation('task:1:payload')).toBeGreaterThan(before)
    expect(context.generation('task:12')).toBe(0)
    expect(context.generation('task:10:payload')).toBe(0)
  })

  it('keeps generations strictly increasing across mixed invalidations', () => {
    const context = make()
    const values = [context.generation('task:1:payload')]
    for (const key of ['task:1', 'task:1:payload', 'task', 'task:1']) {
      context.invalidate(key)
      values.push(context.generation('task:1:payload'))
    }
    for (let i = 1; i < values.length; i++) {
      expect(values[i]!).toBeGreaterThan(values[i - 1]!)
    }
  })

  it('keyCovers matches the key and colon-separated descendants only', () => {
    expect(keyCovers('task:1', 'task:1')).toBe(true)
    expect(keyCovers('task:1', 'task:1:payload')).toBe(true)
    expect(keyCovers('task:1', 'task:12')).toBe(false)
    expect(keyCovers('task:1:payload', 'task:1')).toBe(false)
  })

  it('isolates a throwing listener and survives unsubscribe during notification', () => {
    const context = make()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const calls: string[] = []
    const first = context.subscribe(() => { first(); calls.push('first') })
    context.subscribe(() => { throw new Error('bad listener') })
    let second = 0
    const drop = context.subscribe(() => { second++ })
    context.subscribe(() => { drop() })
    context.invalidate('x')
    context.invalidate('x')
    expect(calls).toEqual(['first'])
    expect(second).toBe(1)
    expect(error).toHaveBeenCalled()
  })

  it('allows a listener to invalidate re-entrantly with new generations visible', () => {
    const context = make()
    const log: string[] = []
    context.subscribe((key) => {
      log.push(`${key}@${context.generation(key)}`)
      if (key === 'task:1') {
        context.invalidate('task:1:payload')
      }
    })
    context.invalidate('task:1')
    expect(log).toEqual(['task:1@1', 'task:1:payload@2'])
  })

  it('rejects empty and non-string keys', () => {
    const context = make()
    for (const bad of ['', undefined, 5, 'x'.repeat(600)]) {
      expect(() => context.invalidate(bad as string)).toThrow(TypeError)
      expect(() => context.generation(bad as string)).toThrow(TypeError)
      expect(() => context.begin(bad as string)).toThrow(TypeError)
    }
  })

  it('stops notifying after unsubscribe, and after disposal', () => {
    const context = make()
    const listener = vi.fn()
    const off = context.subscribe(listener)
    off()
    context.invalidate('a')
    expect(listener).not.toHaveBeenCalled()
    context.subscribe(listener)
    context.dispose()
    context.invalidate('a')
    expect(listener).not.toHaveBeenCalled()
    context.subscribe(listener)()
  })
})

describe('command locks', () => {
  it('grants one holder per resource key until released', () => {
    const context = make()
    expect(context.pending('task:1')).toBe(false)
    expect(context.begin('task:1')).toBe(true)
    expect(context.begin('task:1')).toBe(false)
    expect(context.pending('task:1')).toBe(true)
    expect(context.begin('task:2')).toBe(true)
    context.end('task:1')
    expect(context.pending('task:1')).toBe(false)
    expect(context.begin('task:1')).toBe(true)
  })

  it('releasing an unheld key is harmless', () => {
    const context = make()
    context.end('nothing')
    expect(context.pending('nothing')).toBe(false)
  })

  it('survives invalidation and is shared by every consumer of the context', () => {
    const context = make()
    context.begin('task:1')
    context.invalidate('task:1')
    expect(context.pending('task:1')).toBe(true)
    expect(context.begin('task:1')).toBe(false)
  })

  it('is released and refused by disposal', () => {
    const context = make()
    context.begin('task:1')
    context.dispose()
    expect(context.pending('task:1')).toBe(false)
    expect(context.begin('task:1')).toBe(false)
  })
})

describe('transport through the context', () => {
  it('works like the shared transport', async () => {
    const context = make(async () => ({ status: 200, text: '{"id":9007199254740993}' }))
    expect(await context.transport.read(GET)).toEqual({ kind: 'ok', data: { id: '9007199254740993' } })
    expect(await context.transport.write(POST, 'accepted')).toMatchObject({ kind: 'accepted' })
  })

  it('aborts in-flight reads and writes on disposal with the right classification', async () => {
    const seen: Array<{ aborted: boolean } | undefined> = []
    const context = make((request) => { seen.push(request.signal); return new Promise<RawResponse>(() => {}) })
    const read = context.transport.read(GET)
    const write = context.transport.write(POST, 'accepted')
    context.dispose()
    expect(await read).toEqual({ kind: 'failed', reason: 'cancelled' })
    expect(await write).toEqual({ kind: 'unknown' })
    expect(seen.every((signal) => signal?.aborted === true)).toBe(true)
  })

  it('refuses new work after disposal without calling the host', async () => {
    const request = vi.fn(ok)
    const context = createUiContext({ request, capabilities: [] })
    context.dispose()
    expect(await context.transport.read(GET)).toEqual({ kind: 'failed', reason: 'cancelled' })
    expect(await context.transport.write(POST, 'accepted')).toEqual({ kind: 'cancelledBeforeDispatch' })
    expect(request).not.toHaveBeenCalled()
  })

  it('still honours the caller signal and does not leak listeners onto the context signal', async () => {
    const context = make(() => new Promise<RawResponse>(() => {}))
    const add = vi.spyOn(context.signal, 'addEventListener')
    const remove = vi.spyOn(context.signal, 'removeEventListener')
    const own = new AbortController()
    const pending = context.transport.read({ ...GET, signal: own.signal })
    own.abort()
    expect(await pending).toEqual({ kind: 'failed', reason: 'cancelled' })
    expect(add.mock.calls.length).toBe(remove.mock.calls.length)
    expect(context.signal.aborted).toBe(false)
  })

  it('discards a late read result when a plain structural signal flipped meanwhile', async () => {
    const signal = { aborted: false }
    const context = make(async () => { signal.aborted = true; return { status: 200, text: '[]' } })
    expect(await context.transport.read({ ...GET, signal })).toEqual({ kind: 'failed', reason: 'cancelled' })
  })

  it('does not abort other requests when one caller cancels', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const context = make(async () => { await gate; return { status: 200, text: '1' } })
    const cancelled = new AbortController()
    const a = context.transport.read({ ...GET, signal: cancelled.signal })
    const b = context.transport.read(GET)
    cancelled.abort()
    release()
    expect(await a).toEqual({ kind: 'failed', reason: 'cancelled' })
    expect(await b).toEqual({ kind: 'ok', data: 1 })
  })
})

describe('lifecycle and locale', () => {
  it('exposes an AbortSignal that aborts exactly once on disposal', () => {
    const context = make()
    const onAbort = vi.fn()
    context.signal.addEventListener('abort', onAbort)
    expect(context.signal.aborted).toBe(false)
    context.dispose()
    context.dispose()
    expect(context.signal.aborted).toBe(true)
    expect(onAbort).toHaveBeenCalledTimes(1)
  })

  it('creates its own locale and keeps a supplied one alive after disposal', () => {
    const shared = createLocaleContext({ languages: ['fi'] })
    const withShared = createUiContext({ request: ok, capabilities: [], locale: shared })
    expect(withShared.locale).toBe(shared)
    const listener = vi.fn()
    shared.subscribe(listener)
    withShared.dispose()
    return shared.update({ languages: ['de'] }).then(() => {
      expect(listener).toHaveBeenCalledTimes(1)
      expect(shared.language).toBe('de')
    })
  })

  it('disposes a locale it created', async () => {
    const context = make()
    const listener = vi.fn()
    context.locale.subscribe(listener)
    context.dispose()
    await context.locale.update({ languages: ['sv'] })
    expect(listener).not.toHaveBeenCalled()
  })

  it('is immutable and requires a request handler', () => {
    expect(Object.isFrozen(make())).toBe(true)
    expect(() => createUiContext({ capabilities: [] } as never)).toThrow(TypeError)
    expect(() => createUiContext(undefined as never)).toThrow(TypeError)
  })

  it('keeps independent state per context', () => {
    const one = make()
    const two = make()
    one.invalidate('task:1')
    one.begin('task:1')
    expect(two.generation('task:1')).toBe(0)
    expect(two.pending('task:1')).toBe(false)
  })
})

describe('defineView', () => {
  const mount = () => () => {}

  it('accepts dotted ids', () => {
    expect(defineView({ id: 'shop.orders', label: 'Orders', requires: [], mount }).id).toBe('shop.orders')
  })

  it('returns a frozen, normalized descriptor and registers nothing', () => {
    const input = { id: 'orders', label: 'Orders', requires: ['a', 'a', 'b'], icon: 'box', mount }
    const view = defineView(input)
    expect(Object.isFrozen(view)).toBe(true)
    expect(Object.isFrozen(view.requires)).toBe(true)
    expect(view.requires).toEqual(['a', 'b'])
    input.requires.push('later')
    expect(view.requires).toEqual(['a', 'b'])
    expect(view.mount).toBe(mount)
    expect('group' in view).toBe(false)
  })

  it.each([
    ['uppercase id', { id: 'Orders' }], ['empty id', { id: '' }], ['id with slash', { id: 'a/b' }],
    ['blank label', { label: '  ' }], ['non-array requires', { requires: 'a' }],
    ['non-string requirement', { requires: [1] }], ['empty requirement', { requires: [''] }],
    ['no mount', { mount: undefined }], ['bad icon', { icon: '<svg>' }], ['bad group', { group: '' }]
  ])('rejects %s', (_name, patch) => {
    expect(() => defineView({ id: 'x', label: 'X', requires: [], mount, ...patch } as never)).toThrow(TypeError)
  })

  it('rejects a non-object', () => {
    expect(() => defineView(null as never)).toThrow(TypeError)
  })
})

describe('defineElement', () => {
  const original = (globalThis as { customElements?: unknown }).customElements
  afterEach(() => {
    (globalThis as { customElements?: unknown }).customElements = original
  })

  function fakeRegistry() {
    const map = new Map<string, unknown>()
    const registry = {
      get: (name: string) => map.get(name),
      define: vi.fn((name: string, ctor: unknown) => { map.set(name, ctor) })
    }
    ;(globalThis as { customElements?: unknown }).customElements = registry
    return registry
  }
  class A {}
  class B {}

  it('registers once and is idempotent for the same constructor', () => {
    const registry = fakeRegistry()
    defineElement('vertique-demo', A as never)
    defineElement('vertique-demo', A as never)
    expect(registry.define).toHaveBeenCalledTimes(1)
  })

  it('refuses a different constructor under the same name', () => {
    fakeRegistry()
    defineElement('vertique-demo', A as never)
    expect(() => defineElement('vertique-demo', B as never)).toThrow(/already defined/)
  })

  it.each(['demo', 'Vertique-demo', '1-demo', 'font-face', '-demo', 'vertique demo', ''])(
    'rejects the invalid name %j', (name) => {
      fakeRegistry()
      expect(() => defineElement(name, A as never)).toThrow(TypeError)
    })

  it('rejects a non-constructor and an environment without a registry', () => {
    fakeRegistry()
    expect(() => defineElement('vertique-x', 5 as never)).toThrow(TypeError)
    ;(globalThis as { customElements?: unknown }).customElements = undefined
    expect(() => defineElement('vertique-x', A as never)).toThrow(/no custom element registry/)
  })
})

describe('import side effects', () => {
  it('importing the package registers no element', async () => {
    const registry = fakeRegistryFor()
    vi.resetModules()
    await import('../../main/ts/index.js')
    expect(registry.define).not.toHaveBeenCalled()
    ;(globalThis as { customElements?: unknown }).customElements = undefined
  })

  function fakeRegistryFor() {
    const registry = { get: () => undefined, define: vi.fn() }
    ;(globalThis as { customElements?: unknown }).customElements = registry
    return registry
  }
})

it('ends all mounts and cancels pending reads before notifying the host on a write 401', async () => {
  const notified = vi.fn()
  let release!: (response: RawResponse) => void
  const context = createUiContext({
    capabilities: ['a.read'],
    request: async request => request.method === 'GET' ? new Promise(resolve => { release = resolve })
      : { status: 401, text: '' },
    onSessionExpired: notified
  })
  const mounts = ['first', 'second']
  for (const index of [0, 1]) context.signal.addEventListener('abort', () => { mounts[index] = '' })
  const pending = context.transport.read(GET)
  await context.transport.write(POST, 'accepted')
  expect(mounts).toEqual(['', ''])
  expect(context.can('a.read')).toBe(false)
  release({ status: 200, text: '"late"' })
  expect(await pending).toEqual({ kind: 'failed', reason: 'cancelled' })
  expect(notified).toHaveBeenCalledTimes(1)
})
