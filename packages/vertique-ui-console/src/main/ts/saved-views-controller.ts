// Saved views: loading from the store, saving and removing, and the dialog that names a new one.

import { html, nothing, type LitElement, type TemplateResult } from 'lit'
import { confirmAction } from '@vertique/ui-components'
import type { FocusReturn } from './focus-return.js'
import type { Params } from './routing.js'
import { createSavedView, createSessionSavedViewStore, sanitizeSavedViews } from './saved-views.js'
import type { ConsoleSavedView, ConsoleSavedViewStore } from './types.js'

export type SavedState = 'loading' | 'ready' | 'unavailable'

/** What saved views read from the console and the actions they may ask for. */
export interface SavedViewsEnv {
  readonly focusReturn: FocusReturn
  t(key: string, english: string, args?: Record<string, string | number>): string
  live(): boolean
  /** The store the host supplied, if any. */
  store(): ConsoleSavedViewStore | undefined
  /** The id of the selected destination, if there is one. */
  selectionId(): string | undefined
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
          this.#setItems(sanitizeSavedViews(loaded))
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
      this.#setError(env.t('console.save.failed', "Couldn't save this view. Try again."))
      input.focus()
      return
    }
    this.#setItems([...this.#items, result.view])
    this.#setError('')
    this.closeDialog()
    env.say(env.t('console.save.done', 'Saved view {name}', { name: result.view.label }))
  }

  #errorText(reason: string): string {
    const t = this.#env.t.bind(this.#env)
    switch (reason) {
      case 'empty': return t('console.save.empty', 'Enter a name.')
      case 'tooLong': return t('console.save.tooLong', 'Use 60 characters or fewer.')
      case 'duplicate': return t('console.save.duplicate', 'A saved view with this name already exists.')
      case 'full': return t('console.save.full', 'Remove a saved view before adding another.')
      default: return t('console.save.failed', "Couldn't save this view. Try again.")
    }
  }

  async remove(saved: ConsoleSavedView): Promise<void> {
    const env = this.#env
    const confirmed = await confirmAction(this.#host, {
      title: env.t('console.remove.title', 'Remove saved view?'),
      description: env.t('console.remove.description', 'Removes "{name}" from your saved views. The destination itself is not affected.', { name: saved.label }),
      confirm: env.t('console.remove.confirm', 'Remove'),
      cancel: env.t('console.cancel', 'Cancel'),
      danger: true
    })
    if (!confirmed) return
    try {
      await this.#effectiveStore().remove(saved.id, (this.#abort ?? new AbortController()).signal)
      this.#setItems(this.#items.filter((item) => item.id !== saved.id))
      env.say(env.t('console.remove.done', 'Removed saved view'))
    } catch {
      env.say(env.t('console.remove.failed', "Couldn't remove the saved view."))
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
    const t = (key: string, english: string, args?: Record<string, string | number>): string => this.#env.t(key, english, args)
    const error = this.#error
    return html`<dialog class="save-dialog" aria-labelledby="save-title" @cancel=${() => this.#env.focusReturn.restore()}>
      <form @submit=${(event: SubmitEvent) => { event.preventDefault(); void this.#submit(event.currentTarget as HTMLFormElement) }}>
        <h2 id="save-title">${t('console.save.title', 'Save this view')}</h2>
        <p>${t('console.save.body', 'Saves the destination and its filters. It never saves data, cursors or credentials.')}</p>
        <label for="save-name">${t('console.save.name', 'Name')}</label>
        <input id="save-name" name="name" type="text" maxlength="60" autocomplete="off" aria-invalid=${error ? 'true' : 'false'} aria-describedby=${error ? 'save-error' : nothing} />
        ${error ? html`<span id="save-error" class="field-error" role="alert">${error}</span>` : nothing}
        <div class="row-actions">
          <button class="primary" type="submit">${t('console.save.confirm', 'Save')}</button>
          <button class="quiet" type="button" @click=${() => this.closeDialog()}>${t('console.cancel', 'Cancel')}</button>
        </div>
      </form>
    </dialog>`
  }
}
