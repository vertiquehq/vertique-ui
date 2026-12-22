// Remembers the control that opened a dialog or the drawer so focus can go back to it.

/** The focused element, looking through open shadow roots. */
export function deepActive(): Element | null {
  let active: Element | null = document.activeElement
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
  return active
}

export class FocusReturn {
  #target: Element | null = null

  /** Remembers the focused element, replacing any earlier one. */
  remember(): void {
    this.#target = deepActive()
  }

  /** Remembers the focused element unless one is already remembered. */
  rememberOnce(): void {
    this.#target ??= deepActive()
  }

  /** Focuses the remembered element if it is still on the page, then forgets it. */
  restore(): void {
    const target = this.#target
    this.#target = null
    if (target instanceof HTMLElement && target.isConnected) target.focus({ preventScroll: true })
  }

  forget(): void {
    this.#target = null
  }
}
