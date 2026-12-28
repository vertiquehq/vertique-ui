// Saved views: loading from the store, saving and removing, and the dialog that names a new one.

import { html, nothing, type LitElement, type TemplateResult } from 'lit'
import type { FormatMessage } from '@vertique/ui-core'
import { confirmAction } from '@vertique/ui-components'
import type { FocusReturn } from './focus-return.js'
import type { Params } from './routing.js'
import { createSavedView, createSessionSavedViewStore, sanitizeSavedViews } from './saved-views.js'
import type { ConsoleRouteLimits, ConsoleSavedView, ConsoleSavedViewStore } from './types.js'
import { consoleMessages } from './messages.js'

export type SavedState = 'loading' | 'ready' | 'unavailable'

/** What saved views read from the console and the actions they may ask for. */
export interface SavedViewsEnv {
  readonly focusReturn: FocusReturn
  formatMessage: FormatMessage
  live(): boolean
  /** The store the host supplied, if any. */
  store(): ConsoleSavedViewStore | undefined
  /** The id of the selected destination, if there is one. */
  selectionId(): string | undefined
  routeLimits(): ConsoleRouteLimits | undefined
  params(): Params
  say(text: string): void
}

export class SavedViewsController {
  readonly #host: LitElement
  readonly #env: SavedViewsEnv
  #items: readonly ConsoleSavedView[] = []
  #state: SavedState = 'ready'
  #error = ''
  #sessionStore: ConsoleSavedViewStore | undefined
  #abort: AbortController | undefined

  constructor(host: LitElement, env: SavedViewsEnv) {
    this.#host = host
    this.#env = env
  }

  get items(): readonly ConsoleSavedView[] {
    return this.#items
  }

  get state(): SavedState {
    return this.#state
  }

  /** Drops the store kept for the previous session. */
  resetSession(): void {
    this.#sessionStore = undefined
  }

  /** Cancels a load that is still running and any request that follows its signal. */
  abort(): void {
    this.#abort?.abort()
    this.#abort = undefined
  }

  #setItems(items: readonly ConsoleSavedView[]): void {
    this.#items = items
    this.#host.requestUpdate()
  }

  #setState(state: SavedState): void {
    if (this.#state === state) return
    this.#state = state
    this.#host.requestUpdate()
  }

  #setError(error: string): void {
    if (this.#error === error) return
    this.#error = error
    this.#host.requestUpdate()
  }

  #effectiveStore(): ConsoleSavedViewStore {
    const supplied = this.#env.store()
    if (supplied) return supplied
    this.#sessionStore ??= createSessionSavedViewStore()
    return this.#sessionStore
  }

  load(): void {
    this.#abort?.abort()
    this.#setItems([])
    if (!this.#host.isConnected || !this.#env.live()) return
    const store = this.#effectiveStore()
    const abort = new AbortController()
    this.#abort = abort
    this.#setState('loading')
    Promise.resolve()
      .then(() => store.load(abort.signal))
      .then(
        (loaded) => {
          if (abort.signal.aborted) return
          this.#setItems(sanitizeSavedViews(loaded, this.#env.routeLimits()))
          this.#setState('ready')
        },
        () => {
          if (abort.signal.aborted) return
          this.#setItems([])
          this.#setState('unavailable')
        }
      )
  }

  async #submit(form: HTMLFormElement): Promise<void> {
    const env = this.#env
    const input = form.elements.namedItem('name') as HTMLInputElement
    const id = env.selectionId()
    if (id === undefined) return
    const result = createSavedView(input.value, id, env.params(), this.#items)
    if (!result.ok) {
      this.#setError(this.#errorText(result.reason))
      input.focus()
      return
    }
    const abort = this.#abort ?? new AbortController()
    try {
      await this.#effectiveStore().save(result.view, abort.signal)
    } catch {
      this.#setError(env.formatMessage(consoleMessages.saveFailed))
      input.focus()
      return
    }
    this.#setItems([...this.#items, result.view])
    this.#setError('')
    this.closeDialog()
    env.say(env.formatMessage(consoleMessages.saveDone, { name: result.view.label }))
  }

  #errorText(reason: string): string {
    const formatMessage = this.#env.formatMessage.bind(this.#env)
    switch (reason) {
      case 'empty': return formatMessage(consoleMessages.saveEmpty)
      case 'tooLong': return formatMessage(consoleMessages.saveTooLong)
      case 'duplicate': return formatMessage(consoleMessages.saveDuplicate)
      case 'full': return formatMessage(consoleMessages.saveFull)
      default: return formatMessage(consoleMessages.saveFailed)
    }
  }

  async remove(saved: ConsoleSavedView): Promise<void> {
    const env = this.#env
    const confirmed = await confirmAction(this.#host, {
      title: env.formatMessage(consoleMessages.removeTitle),
      description: env.formatMessage(consoleMessages.removeDescription, { name: saved.label }),
      confirm: env.formatMessage(consoleMessages.removeConfirm),
      cancel: env.formatMessage(consoleMessages.cancel),
      danger: true
    })
    if (!confirmed) return
    try {
      await this.#effectiveStore().remove(saved.id, (this.#abort ?? new AbortController()).signal)
      this.#setItems(this.#items.filter((item) => item.id !== saved.id))
      env.say(env.formatMessage(consoleMessages.removeDone))
    } catch {
      env.say(env.formatMessage(consoleMessages.removeFailed))
    }
  }

  openDialog(): void {
    this.#setError('')
    this.#env.focusReturn.rememberOnce()
    void this.#host.updateComplete.then(() => {
      const root = this.#host.renderRoot
      const dialog = root.querySelector<HTMLDialogElement>('dialog.save-dialog')
      const input = root.querySelector<HTMLInputElement>('dialog.save-dialog input')
      if (input) input.value = ''
      if (dialog && !dialog.open) dialog.showModal()
      input?.focus()
    })
  }

  closeDialog(): void {
    const dialog = this.#host.renderRoot.querySelector<HTMLDialogElement>('dialog.save-dialog')
    if (dialog?.open) dialog.close()
    this.#env.focusReturn.restore()
  }

  renderDialog(): TemplateResult {
    const formatMessage: FormatMessage = (descriptor, values) => this.#env.formatMessage(descriptor, values)
    const error = this.#error
    return html`<dialog class="save-dialog" aria-labelledby="save-title" @cancel=${() => this.#env.focusReturn.restore()}>
      <form @submit=${(event: SubmitEvent) => { event.preventDefault(); void this.#submit(event.currentTarget as HTMLFormElement) }}>
        <h2 id="save-title">${formatMessage(consoleMessages.saveTitle)}</h2>
        <p>${formatMessage(consoleMessages.saveBody)}</p>
        <label for="save-name">${formatMessage(consoleMessages.saveName)}</label>
        <input id="save-name" name="name" type="text" maxlength="60" autocomplete="off" aria-invalid=${error ? 'true' : 'false'} aria-describedby=${error ? 'save-error' : nothing} />
        ${error ? html`<span id="save-error" class="field-error" role="alert">${error}</span>` : nothing}
        <div class="row-actions">
          <button class="primary" type="submit">${formatMessage(consoleMessages.saveConfirm)}</button>
          <button class="quiet" type="button" @click=${() => this.closeDialog()}>${formatMessage(consoleMessages.cancel)}</button>
        </div>
      </form>
    </dialog>`
  }
}
