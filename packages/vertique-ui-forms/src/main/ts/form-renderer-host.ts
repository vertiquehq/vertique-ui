// Mounts, updates and disposes the application renderer that takes over the body of a <vertique-form>.

import type { FormRenderer, FormRendererContext, FormRendererHandle } from './form-types.js'

export class RendererHost {
  readonly #element: HTMLElement
  readonly #onFail: () => void
  #custom:
    | { renderer: FormRenderer; root: HTMLElement; handle: FormRendererHandle; key: string }
    | undefined
  #failed: string | undefined

  constructor(element: HTMLElement, onFail: () => void) {
    this.#element = element
    this.#onFail = onFail
  }

  get handle(): FormRendererHandle | undefined {
    return this.#custom?.handle
  }

  get mounted(): boolean {
    return this.#custom !== undefined
  }

  /** Whether the renderer for this key failed and stays unmounted. */
  failedFor(key: string): boolean {
    return this.#failed === key
  }

  clearFailure(): void {
    this.#failed = undefined
  }

  /** Mounts the renderer when it is eligible, re-renders it, and disposes it when it no longer applies. */
  sync(
    renderer: FormRenderer | undefined,
    key: string,
    eligible: boolean,
    hasLocale: boolean,
    context: () => FormRendererContext
  ): void {
    if (!renderer || !eligible || this.#failed === key) {
      this.dispose()
      return
    }
    if (this.#custom && (this.#custom.renderer !== renderer || this.#custom.key !== key)) {
      this.dispose()
    }
    if (!hasLocale) return
    if (!this.#custom) {
      const root = document.createElement('div')
      root.slot = 'renderer'
      this.#element.append(root)
      try {
        const handle = renderer.mount(root, context())
        this.#custom = { renderer, root, handle, key }
      } catch {
        root.remove()
        this.#fail(key)
        return
      }
    }
    try {
      this.#custom.handle.render(context())
    } catch {
      this.#fail(key)
    }
  }

  dispose(): void {
    const custom = this.#custom
    if (!custom) return
    this.#custom = undefined
    try {
      custom.handle.dispose()
    } catch {
      /* removed regardless */
    }
    custom.root.remove()
  }

  #fail(key: string): void {
    this.dispose()
    this.#failed = key
    this.#onFail()
  }
}
