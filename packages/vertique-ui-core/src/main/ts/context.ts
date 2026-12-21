// The per-host UI context: authenticated transport, capabilities, locale, invalidation and shared
// command locks. Importing this module registers nothing.

import { createLocaleContext } from './locale.js'
import type { DisposableLocaleContext, LocaleContext } from './locale.js'
import { createTransport } from './transport.js'
import type { CancelSignal, RawRequest, ReadResult, RequestHandler, Transport, WriteResult } from './transport.js'

export interface UiContext {
  readonly transport: Transport
  readonly locale: LocaleContext
  /** Aborts when the context is disposed. */
  readonly signal: AbortSignal
  /** Whether the host passed this exact action string. Always false after disposal. */
  can(action: string): boolean
  /** Changes whenever the key or any ancestor key is invalidated. Equal values mean no invalidation in between. */
  generation(key: string): number
  /** Advances the key's generation, then notifies subscribers synchronously with that key. */
  invalidate(key: string, reason?: 'revoked'): void
  subscribe(listener: (key: string, reason?: 'revoked') => void): () => void
  /** Takes the exclusive command lock for the key. False when it is already held. */
  begin(key: string): boolean
  end(key: string): void
  pending(key: string): boolean
  dispose(): void
}

export interface UiContextOptions {
  /** Called once on HTTP 401, after every mounted view has lost its context. */
  onSessionExpired?: () => void
  request: RequestHandler
  /** Effective actions: installed routes intersected with caller and host policy. Exact REST strings. */
  capabilities: Iterable<string>
  /** Shared locale context. When omitted the context creates and later disposes its own. */
  locale?: LocaleContext
}

export interface ViewDescriptor {
  id: string
  label: string
  requires: readonly string[]
  icon?: string
  group?: string
  mount(
    container: HTMLElement, context: UiContext, signal: AbortSignal
  ): Promise<() => void> | (() => void)
}

const MAX_KEY = 512
const VIEW_ID = /^[a-z][a-z0-9._-]{0,63}$/
const ICON = /^[a-z][a-z0-9-]{0,63}$/
const ELEMENT_NAME = /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/
const RESERVED_ELEMENTS = new Set([
  'annotation-xml', 'color-profile', 'font-face', 'font-face-src', 'font-face-uri', 'font-face-format',
  'font-face-name', 'missing-glyph'
])

function checkKey(key: unknown): string {
  if (typeof key !== 'string' || key.length === 0 || key.length > MAX_KEY) {
    throw new TypeError('context key must be a non-empty string')
  }
  return key
}

/** True when invalidating `parent` also invalidates `key`: the same key or a `:`-separated descendant. */
export function keyCovers(parent: string, key: string): boolean {
  return key === parent || key.startsWith(`${parent}:`)
}

function ancestorsOf(key: string): string[] {
  const result: string[] = []
  let at = key.lastIndexOf(':')
  while (at > 0) {
    result.push(key.slice(0, at))
    at = key.lastIndexOf(':', at - 1)
  }
  return result
}

interface Abortable extends CancelSignal {
  addEventListener?: (type: 'abort', listener: () => void, options?: { once: boolean }) => void
  removeEventListener?: (type: 'abort', listener: () => void) => void
}

/** A signal that aborts when the context is disposed or the caller's signal aborts. */
function link(contextSignal: AbortSignal, caller: CancelSignal | undefined): {
  signal: AbortSignal
  release(): void
} {
  const controller = new AbortController()
  const abort = (): void => controller.abort()
  contextSignal.addEventListener('abort', abort, { once: true })
  const source = caller as Abortable | undefined
  if (source?.aborted === true) {
    controller.abort()
  } else if (typeof source?.addEventListener === 'function') {
    source.addEventListener('abort', abort, { once: true })
  }
  return {
    signal: controller.signal,
    release(): void {
      contextSignal.removeEventListener('abort', abort)
      source?.removeEventListener?.('abort', abort)
    }
  }
}

export function createUiContext(options: UiContextOptions): UiContext {
  if (typeof options !== 'object' || options === null || typeof options.request !== 'function') {
    throw new TypeError('createUiContext: expected { request, capabilities }')
  }
  const lifetime = new AbortController()
  const capabilities = new Set<string>()
  for (const action of options.capabilities ?? []) {
    if (typeof action === 'string' && action.length > 0) {
      capabilities.add(action)
    }
  }
  const ownedLocale: DisposableLocaleContext | undefined =
    options.locale === undefined ? createLocaleContext() : undefined
  const locale: LocaleContext = options.locale ?? ownedLocale!
  const counters = new Map<string, number>()
  const locks = new Set<string>()
  const listeners = new Set<(key: string, reason?: 'revoked') => void>()
  let disposed = false

  const inner = createTransport(options.request)

  function expire(): void {
    if (disposed) return
    context.dispose()
    options.onSessionExpired?.()
  }

  const transport: Transport = Object.freeze({
    async read<T>(request: RawRequest): Promise<ReadResult<T>> {
      if (disposed) {
        return { kind: 'failed', reason: 'cancelled' }
      }
      const linked = link(lifetime.signal, request?.signal)
      try {
        const result = await inner.read<T>({ ...request, signal: linked.signal })
        if (result.kind === 'problem' && result.problem.status === 401) expire()
        // a structural signal without events (a plain { aborted } object) is only visible after the fact
        return request?.signal?.aborted === true && result.kind !== 'failed'
          ? { kind: 'failed', reason: 'cancelled' }
          : result
      } finally {
        linked.release()
      }
    },
    async write<T = void>(
      request: RawRequest, success: 'accepted' | 'applied'
    ): Promise<WriteResult<T>> {
      if (disposed) {
        return { kind: 'cancelledBeforeDispatch' }
      }
      const linked = link(lifetime.signal, request?.signal)
      try {
        const result = await inner.write<T>({ ...request, signal: linked.signal }, success)
        if (result.kind === 'refused' && result.problem.status === 401) expire()
        return result
      } finally {
        linked.release()
      }
    }
  })

  function generation(key: string): number {
    checkKey(key)
    let total = counters.get(key) ?? 0
    for (const ancestor of ancestorsOf(key)) {
      total += counters.get(ancestor) ?? 0
    }
    return total
  }

  function invalidate(key: string, reason?: 'revoked'): void {
    checkKey(key)
    if (disposed) {
      return
    }
    // the generation moves first so a listener that re-reads already sees the new value
    counters.set(key, (counters.get(key) ?? 0) + 1)
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) {
        continue
      }
      try {
        if (reason) listener(key, reason)
        else listener(key)
      } catch (error) {
        const sink = (globalThis as { reportError?: (e: unknown) => void }).reportError
        if (typeof sink === 'function') {
          sink(error)
        } else {
          console.error(error)
        }
      }
    }
  }

  const context: UiContext = Object.freeze({
    transport,
    locale,
    signal: lifetime.signal,
    can(action: string): boolean {
      return !disposed && typeof action === 'string' && capabilities.has(action)
    },
    generation,
    invalidate,
    subscribe(listener: (key: string, reason?: 'revoked') => void): () => void {
      if (typeof listener !== 'function') {
        throw new TypeError('subscribe: expected a listener')
      }
      if (disposed) {
        return () => {}
      }
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    begin(key: string): boolean {
      checkKey(key)
      if (disposed || locks.has(key)) {
        return false
      }
      locks.add(key)
      return true
    },
    end(key: string): void {
      checkKey(key)
      locks.delete(key)
    },
    pending(key: string): boolean {
      checkKey(key)
      return locks.has(key)
    },
    dispose(): void {
      if (disposed) {
        return
      }
      disposed = true
      listeners.clear()
      locks.clear()
      capabilities.clear()
      lifetime.abort()
      ownedLocale?.dispose()
    }
  })
  return context
}

/**
 * Validates and freezes a view descriptor. A view is a value; nothing is registered.
 * Throws TypeError for a malformed descriptor.
 */
export function defineView(view: ViewDescriptor): ViewDescriptor {
  if (typeof view !== 'object' || view === null) {
    throw new TypeError('defineView: expected a descriptor')
  }
  const { id, label, requires, icon, group, mount } = view
  if (typeof id !== 'string' || !VIEW_ID.test(id)) {
    throw new TypeError('defineView: id must start with a lowercase letter and use lowercase letters, digits, dots, underscores and hyphens')
  }
  if (typeof label !== 'string' || label.trim().length === 0) {
    throw new TypeError(`defineView: view "${id}" needs a label`)
  }
  if (!Array.isArray(requires) || requires.some((action) => typeof action !== 'string' || action.length === 0)) {
    throw new TypeError(`defineView: view "${id}" requires must list action strings`)
  }
  if (typeof mount !== 'function') {
    throw new TypeError(`defineView: view "${id}" needs a mount function`)
  }
  if (icon !== undefined && (typeof icon !== 'string' || !ICON.test(icon))) {
    throw new TypeError(`defineView: view "${id}" icon must be a kebab-case name`)
  }
  if (group !== undefined && (typeof group !== 'string' || group.trim().length === 0)) {
    throw new TypeError(`defineView: view "${id}" group must be text`)
  }
  const frozen: ViewDescriptor = {
    id,
    label,
    requires: Object.freeze([...new Set(requires)]),
    mount
  }
  if (icon !== undefined) {
    frozen.icon = icon
  }
  if (group !== undefined) {
    frozen.group = group
  }
  return Object.freeze(frozen)
}

/**
 * Registers a custom element. Idempotent for the same constructor; a different constructor under the
 * same name is an error, because a browser cannot remove or replace a definition.
 */
export function defineElement(name: string, ctor: CustomElementConstructor): void {
  if (typeof name !== 'string' || !ELEMENT_NAME.test(name) || RESERVED_ELEMENTS.has(name)) {
    throw new TypeError(`defineElement: "${String(name)}" is not a valid custom element name`)
  }
  if (typeof ctor !== 'function') {
    throw new TypeError('defineElement: expected an element constructor')
  }
  const registry = (globalThis as { customElements?: CustomElementRegistry }).customElements
  if (registry === undefined) {
    throw new Error('defineElement: no custom element registry in this environment')
  }
  const existing = registry.get(name)
  if (existing === ctor) {
    return
  }
  if (existing !== undefined) {
    throw new Error(`defineElement: "${name}" is already defined by a different constructor`)
  }
  registry.define(name, ctor)
}
