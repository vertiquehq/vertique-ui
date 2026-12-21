import type { UiContext, ViewDescriptor } from '@vertique/ui-core'

export type MountStatus = 'idle' | 'loading' | 'ready' | 'failed'

export interface MountHost {
  createContainer(): HTMLElement
  attach(container: HTMLElement): void
  detach(container: HTMLElement): void
  /** Called only for the mount that is still current. */
  onStatus(status: MountStatus): void
}

interface Active {
  readonly view: ViewDescriptor
  readonly context: UiContext
  readonly container: HTMLElement
  readonly abort: AbortController
  readonly stopParent: () => void
  teardown?: () => void
  tornDown: boolean
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return !!value && typeof (value as { then?: unknown }).then === 'function'
}

/**
 * Owns exactly one mounted view. Every replacement, failure, abort and unmount
 * tears the previous mount down once, and late async results are discarded.
 */
export class MountController {
  private active: Active | undefined

  constructor(private readonly host: MountHost) {}

  get view(): ViewDescriptor | undefined { return this.active?.view }
  get context(): UiContext | undefined { return this.active?.context }
  get container(): HTMLElement | undefined { return this.active?.container }

  mount(view: ViewDescriptor, context: UiContext, parentSignal?: AbortSignal): void {
    this.unmount()
    if (parentSignal?.aborted) return
    const abort = new AbortController()
    const container = this.host.createContainer()
    const onParentAbort = (): void => {
      if (this.active === active) this.unmount()
    }
    const stopParent = (): void => parentSignal?.removeEventListener('abort', onParentAbort)
    parentSignal?.addEventListener('abort', onParentAbort, { once: true })
    const active: Active = { view, context, container, abort, stopParent, tornDown: false }
    this.active = active
    this.host.attach(container)
    this.host.onStatus('loading')
    let result: unknown
    try {
      result = view.mount(container, context, abort.signal)
    } catch {
      this.fail(active)
      return
    }
    if (isThenable(result)) {
      result.then(
        (teardown) => {
          this.store(active, teardown)
          if (this.active === active && !abort.signal.aborted) this.host.onStatus('ready')
        },
        () => {
          if (this.active === active) this.fail(active)
        }
      )
      return
    }
    this.store(active, result)
    this.host.onStatus('ready')
  }

  unmount(): void {
    const active = this.active
    if (!active) return
    this.active = undefined
    this.release(active)
    this.host.onStatus('idle')
  }

  private store(active: Active, teardown: unknown): void {
    if (typeof teardown !== 'function') return
    active.teardown = teardown as () => void
    // A mount that finished after it was replaced or aborted must clean up at once.
    if (this.active !== active || active.abort.signal.aborted) this.run(active)
  }

  private fail(active: Active): void {
    this.active = undefined
    this.release(active)
    this.host.onStatus('failed')
  }

  private release(active: Active): void {
    active.stopParent()
    active.abort.abort()
    this.run(active)
    this.host.detach(active.container)
  }

  private run(active: Active): void {
    if (active.tornDown || !active.teardown) return
    active.tornDown = true
    try {
      active.teardown()
    } catch {
      // A failing teardown must not block the next view.
    }
  }
}
