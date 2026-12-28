// Keeps field widgets alive across renders. The form declares which field wants which widget
// while it renders; after the DOM is committed this class mounts, updates and disposes widgets so that a
// failing or replaced widget never leaves a stale control or a half-edited value behind.

import type { FieldState, FieldWidget, FieldWidgetHandle } from './form-types.js'

interface Request {
  widget: FieldWidget
  state: FieldState
  emit: (value: unknown, invalid?: boolean) => void
}

interface Mounted {
  widget: FieldWidget
  container: HTMLElement
  handle: FieldWidgetHandle
}

export class WidgetHost {
  readonly #requests = new Map<number, Request>()
  readonly #mounted = new Map<number, Mounted>()
  readonly #failed = new Set<number>()
  readonly #onFailure: (id: number) => void

  constructor(onFailure: (id: number) => void) {
    this.#onFailure = onFailure
  }

  /** True when a widget for this field failed and the built-in control must be used instead. */
  failed(id: number): boolean {
    return this.#failed.has(id)
  }

  /** Clears the request list at the start of a render. */
  begin(): void {
    this.#requests.clear()
  }

  /** Declares that the placeholder for `id` should hold this widget. */
  request(id: number, request: Request): void {
    this.#requests.set(id, request)
  }

  /** Mounts, updates or disposes after the DOM is committed. */
  reconcile(root: ParentNode): void {
    const placeholders = new Map<number, HTMLElement>()
    for (const element of root.querySelectorAll<HTMLElement>('[data-vq-widget]')) {
      const id = Number(element.getAttribute('data-vq-widget'))
      if (Number.isSafeInteger(id)) placeholders.set(id, element)
    }
    for (const [id, mounted] of [...this.#mounted]) {
      const wanted = this.#requests.get(id)
      const container = placeholders.get(id)
      if (!wanted || !container || container !== mounted.container || wanted.widget !== mounted.widget) {
        this.#dispose(id)
      }
    }
    for (const [id, request] of this.#requests) {
      const container = placeholders.get(id)
      if (!container || this.#failed.has(id)) continue
      const mounted = this.#mounted.get(id)
      if (mounted) {
        try {
          mounted.handle.update(request.state)
        } catch {
          this.#fail(id)
        }
        continue
      }
      try {
        const handle = request.widget.mount(container, request.state, request.emit)
        this.#mounted.set(id, { widget: request.widget, container, handle })
      } catch {
        container.replaceChildren()
        this.#fail(id)
      }
    }
  }

  focus(id: number): boolean {
    const mounted = this.#mounted.get(id)
    if (!mounted?.handle.focus) return false
    try {
      mounted.handle.focus()
      return true
    } catch {
      return false
    }
  }

  /** Forgets failures, for example after the model changed. */
  reset(): void {
    this.disposeAll()
    this.#failed.clear()
  }

  disposeAll(): void {
    for (const id of [...this.#mounted.keys()]) this.#dispose(id)
    this.#requests.clear()
  }

  #fail(id: number): void {
    this.#failed.add(id)
    this.#dispose(id)
    this.#onFailure(id)
  }

  #dispose(id: number): void {
    const mounted = this.#mounted.get(id)
    if (!mounted) return
    this.#mounted.delete(id)
    try {
      mounted.handle.dispose()
    } catch {
      /* a widget that fails to dispose is dropped anyway */
    }
    mounted.container.replaceChildren()
  }
}
