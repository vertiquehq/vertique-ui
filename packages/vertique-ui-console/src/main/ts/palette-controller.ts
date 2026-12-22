// The search palette: its open state, query, active entry, keyboard handling and dialog.

import { html, nothing, type LitElement, type TemplateResult } from 'lit'
import type { ViewDescriptor } from '@vertique/ui-core'
import { icon } from '@vertique/ui-components'
import type { FocusReturn } from './focus-return.js'
import type { Params } from './routing.js'
import { visibleSavedViews } from './saved-views.js'
import { buildEntries, moveIndex, permittedCommands, rankEntries, type SearchEntry } from './search.js'
import type { ConsoleCommand, ConsoleSavedView } from './types.js'

/** What the palette reads from the console and the actions it may ask for. */
export interface PaletteEnv {
  readonly focusReturn: FocusReturn
  t(key: string, english: string, args?: Record<string, string | number>): string
  live(): boolean
  permitted(): readonly ViewDescriptor[]
  permittedIds(): ReadonlySet<string>
  saved(): readonly ConsoleSavedView[]
  commands(): readonly ConsoleCommand[] | undefined
  can(action: string): boolean
  /** The id of the selected destination, if there is one. */
  selectionId(): string | undefined
  /** Opens a destination and moves focus to the main region. */
  open(view: string, params?: Params): void
  openSaveDialog(): void
  say(text: string): void
}

export class PaletteController {
  readonly #host: LitElement
  readonly #env: PaletteEnv
  #open = false
  #query = ''
  #active = 0

  constructor(host: LitElement, env: PaletteEnv) {
    this.#host = host
    this.#env = env
  }

  get isOpen(): boolean {
    return this.#open
  }

  open(): void {
    if (!this.#env.live()) return
    this.#env.focusReturn.remember()
    this.#query = ''
    this.#active = 0
    this.#open = true
    this.#host.requestUpdate()
    void this.#host.updateComplete.then(() => {
      const root = this.#host.renderRoot
      const dialog = root.querySelector<HTMLDialogElement>('dialog.palette')
      if (dialog && !dialog.open) dialog.showModal()
      root.querySelector<HTMLInputElement>('dialog.palette input')?.focus()
    })
  }

  close(restore: boolean): void {
    const dialog = this.#host.renderRoot.querySelector<HTMLDialogElement>('dialog.palette')
    if (dialog?.open) dialog.close()
    this.#setOpen(false)
    if (restore) this.#env.focusReturn.restore()
  }

  #setOpen(open: boolean): void {
    if (this.#open === open) return
    this.#open = open
    this.#host.requestUpdate()
  }

  #setQuery(query: string): void {
    if (this.#query === query) return
    this.#query = query
    this.#host.requestUpdate()
  }

  #setActive(active: number): void {
    if (this.#active === active) return
    this.#active = active
    this.#host.requestUpdate()
  }

  #entries(): SearchEntry[] {
    const env = this.#env
    const openable = env.permittedIds()
    return rankEntries(
      buildEntries({
        t: (key, english, args) => env.t(key, english, args),
        destinations: env.permitted(),
        saved: visibleSavedViews(env.saved(), openable),
        commands: permittedCommands(env.commands(), openable, (action) => env.can(action)),
        canSaveCurrent: env.selectionId() !== undefined
      }),
      this.#query
    )
  }

  async #run(entry: SearchEntry): Promise<void> {
    const env = this.#env
    this.close(false)
    const action = entry.action
    if (action.type === 'navigate') {
      env.focusReturn.forget()
      env.open(action.view, action.params)
    } else if (action.type === 'save-view') {
      env.openSaveDialog()
    } else {
      env.focusReturn.restore()
      try {
        await action.run()
      } catch {
        env.say(env.t('console.command.failed', "That command couldn't be completed."))
      }
    }
  }

  #onKey(event: KeyboardEvent, entries: readonly SearchEntry[]): void {
    if (event.isComposing) return
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); this.#setActive(moveIndex(this.#active, 1, entries.length)); break
      case 'ArrowUp': event.preventDefault(); this.#setActive(moveIndex(this.#active, -1, entries.length)); break
      case 'Home': if (entries.length > 0) { event.preventDefault(); this.#setActive(0) } break
      case 'End': if (entries.length > 0) { event.preventDefault(); this.#setActive(entries.length - 1) } break
      case 'Enter': {
        const entry = entries[this.#active]
        if (entry) { event.preventDefault(); void this.#run(entry) }
        break
      }
      default: break
    }
  }

  render(): TemplateResult | typeof nothing {
    if (!this.#open) return nothing
    const t = (key: string, english: string, args?: Record<string, string | number>): string => this.#env.t(key, english, args)
    const entries = this.#entries()
    const activeId = entries[this.#active] ? `opt-${this.#active}` : undefined
    const kinds: Record<SearchEntry['kind'], string> = {
      destination: t('console.kind.destination', 'Destination'),
      saved: t('console.kind.saved', 'Saved view'),
      command: t('console.kind.command', 'Command'),
      action: t('console.kind.action', 'Action')
    }
    return html`<dialog class="palette" aria-labelledby="palette-title" @cancel=${() => { this.#setOpen(false); this.#env.focusReturn.restore() }} @click=${(event: MouseEvent) => { if (event.target === event.currentTarget) this.close(true) }}>
      <h2 id="palette-title" class="vh">${t('console.search.title', 'Search')}</h2>
      <div class="palette-field">
        ${icon('search')}
        <input type="text" role="combobox" autocomplete="off" spellcheck="false" aria-expanded=${entries.length > 0 ? 'true' : 'false'} aria-controls=${entries.length > 0 ? 'palette-list' : nothing} aria-autocomplete="list"
          aria-activedescendant=${activeId ?? nothing} aria-label=${t('console.search.label', 'Search destinations and commands')}
          placeholder=${t('console.search.placeholder', 'Type to search')} .value=${this.#query}
          @input=${(event: InputEvent) => { this.#setQuery((event.target as HTMLInputElement).value); this.#setActive(0) }}
          @keydown=${(event: KeyboardEvent) => this.#onKey(event, entries)} />
        <kbd>Esc</kbd>
      </div>
      ${entries.length === 0
        ? html`<p class="no-results">${t('console.search.none', 'Nothing matches.')}</p>`
        : html`<ul class="results" id="palette-list" role="listbox" aria-label=${t('console.search.results', 'Results')}>
            ${entries.map((entry, index) => html`<li id=${`opt-${index}`} role="option" aria-selected=${index === this.#active ? 'true' : 'false'}
              @mouseenter=${() => { this.#setActive(index) }} @click=${() => void this.#run(entry)}>
              <span class="opt-main">${entry.label}${entry.description ? html`<span class="opt-desc">${entry.description}</span>` : nothing}</span>
              <span class="opt-kind">${kinds[entry.kind]}</span></li>`)}
          </ul>`}
      <p class="vh" role="status">${t('console.search.count', '{count} results', { count: entries.length })}</p>
      <div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> ${t('console.search.move', 'to move')}</span><span><kbd>Enter</kbd> ${t('console.search.open.hint', 'to open')}</span></div>
    </dialog>`
  }
}
