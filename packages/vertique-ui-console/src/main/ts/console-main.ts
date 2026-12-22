// The main region around a mounted view: status panels, the overview and its figure cards.

import { html, nothing, type TemplateResult } from 'lit'
import { classMap } from 'lit/directives/class-map.js'
import { repeat } from 'lit/directives/repeat.js'
import type { FormatMessage, ViewDescriptor } from '@vertique/ui-core'
import { icon } from '@vertique/ui-components'
import { shortcutLabel } from './keyboard.js'
import type { MountStatus } from './mount-controller.js'
import { figureText, describeFigure, freshness, visibleCards } from './overview.js'
import { sanitizeParams, type Params } from './routing.js'
import { visibleSavedViews } from './saved-views.js'
import type { SavedState } from './saved-views-controller.js'
import type { ConsoleElementEventMap, ConsoleOverviewCard, ConsoleSavedView } from './types.js'
import { OVERVIEW_ID, groupViews, type Selection } from './views.js'
import { consoleMessages } from './messages.js'

/** What the main region reads from the console and the actions it may ask for. */
export interface MainView {
  formatMessage: FormatMessage
  formatNumber(n: number): string
  date(value?: string | number | Date | null): string
  can(action: string): boolean
  readonly live: boolean
  readonly sessionEnded: boolean
  readonly selection: Selection
  readonly status: MountStatus
  readonly workspace: string | undefined
  readonly shortcuts: boolean
  readonly overview: readonly ConsoleOverviewCard[] | undefined
  readonly permitted: readonly ViewDescriptor[]
  readonly permittedIds: ReadonlySet<string>
  readonly saved: readonly ConsoleSavedView[]
  readonly savedState: SavedState
  navigate(view: string, params?: Params): void
  openSearch(): void
  removeSaved(saved: ConsoleSavedView): void
  retry(): void
  fire<K extends keyof ConsoleElementEventMap>(name: K, detail: ConsoleElementEventMap[K]['detail']): void
}

export function renderState(view: MainView): TemplateResult | typeof nothing {
  const { formatMessage } = view
  if (!view.live) {
    return html`<div class="state" role="status">
      <p class="eyebrow"><span class="pulse"></span>${formatMessage(consoleMessages.waitingEyebrow)}</p>
      <h2>${view.sessionEnded ? formatMessage(consoleMessages.endedTitle) : formatMessage(consoleMessages.waitingTitle)}</h2>
      <p>${view.sessionEnded
        ? formatMessage(consoleMessages.endedBody)
        : formatMessage(consoleMessages.waitingBody)}</p>
    </div>`
  }
  const selection = view.selection
  if (selection.kind === 'overview') return renderOverview(view)
  if (selection.kind === 'unavailable') {
    const fallback = view.permitted[0]
    return html`<div class="state">
      <p class="eyebrow">${formatMessage(consoleMessages.unavailableEyebrow)}</p>
      <h2>${formatMessage(consoleMessages.unavailableTitle)}</h2>
      <p>${formatMessage(consoleMessages.unavailableBody)}</p>
      <div class="row-actions">
        <button class="primary" type="button" @click=${() => view.navigate(fallback?.id ?? OVERVIEW_ID)}>${fallback ? formatMessage(consoleMessages.go, { name: fallback.label }) : formatMessage(consoleMessages.go, { name: formatMessage(consoleMessages.overview) })}</button>
      </div>
    </div>`
  }
  if (view.status === 'failed') {
    return html`<div class="state" role="alert">
      <p class="eyebrow">${formatMessage(consoleMessages.failedEyebrow)}</p>
      <h2>${formatMessage(consoleMessages.failedTitle)}</h2>
      <p>${formatMessage(consoleMessages.failedBody)}</p>
      <div class="row-actions"><button class="primary" type="button" @click=${() => view.retry()}>${formatMessage(consoleMessages.retry)}</button></div>
    </div>`
  }
  if (view.status === 'loading') {
    return html`<div class="state" role="status" aria-busy="true">
      <p class="eyebrow"><span class="pulse"></span>${formatMessage(consoleMessages.loadingEyebrow)}</p>
      <h2>${formatMessage(consoleMessages.loadingTitle, { name: selection.view.label })}</h2>
    </div>`
  }
  return nothing
}

export function renderOverview(view: MainView): TemplateResult {
  const { formatMessage } = view
  const cards = visibleCards(view.overview, view.permittedIds, (action) => view.can(action))
  const saved = visibleSavedViews(view.saved, view.permittedIds)
  const shortcut = view.shortcuts ? shortcutLabel(typeof navigator === 'undefined' ? undefined : navigator.platform) : ''
  return html`<section class="overview" aria-labelledby="overview-title">
    <div class="overview-head">
      <div>
        <p class="eyebrow">${view.workspace || formatMessage(consoleMessages.product)}</p>
        <h2 id="overview-title">${formatMessage(consoleMessages.overview)}</h2>
      </div>
      <div class="row-actions">
        <button class="search-button" type="button" @click=${() => view.openSearch()}>${icon('search')}<span>${formatMessage(consoleMessages.searchOpen)}</span>${shortcut ? html`<kbd>${shortcut}</kbd>` : nothing}</button>
      </div>
    </div>
    <section class="section" aria-labelledby="ov-figures">
      <h3 id="ov-figures">${formatMessage(consoleMessages.overviewFigures)}</h3>
      ${cards.length === 0
        ? html`<p class="small-note">${formatMessage(consoleMessages.overviewNoFigures)}</p>`
        : html`<ul class="tiles">${repeat(cards, (card) => card.id, (card) => renderCard(view, card))}</ul>`}
    </section>
    <section class="section" aria-labelledby="ov-destinations">
      <h3 id="ov-destinations">${formatMessage(consoleMessages.overviewDestinations)}</h3>
      ${view.permitted.length === 0
        ? html`<p class="small-note">${formatMessage(consoleMessages.overviewNoDestinations)}</p>`
        : html`<div class="dest-groups">${groupViews(view.permitted).map((group) => html`<div class="dest-group">
            ${group.group ? html`<h4>${group.group}</h4>` : nothing}
            <ul>${group.views.map((item) => html`<li>
              <button class="dest" type="button" @click=${() => view.navigate(item.id)}>${icon(item.icon ?? '')}<span class="dest-label">${item.label}</span>${icon('arrow-right')}</button>
            </li>`)}</ul>
          </div>`)}</div>`}
    </section>
    <section class="section" aria-labelledby="ov-saved">
      <h3 id="ov-saved">${formatMessage(consoleMessages.saved)}</h3>
      ${view.savedState === 'unavailable'
        ? html`<p class="small-note" role="status">${formatMessage(consoleMessages.savedUnavailable)}</p>`
        : saved.length === 0
          ? html`<p class="small-note">${formatMessage(consoleMessages.savedNone)}</p>`
          : html`<ul class="chips">${saved.map((item) => html`<li class="chip">
              <button class="chip-link" type="button" @click=${() => view.navigate(item.view, sanitizeParams(item.params))}>${icon('funnel')}<span>${item.label}</span></button>
              <button class="chip-remove" type="button" aria-label=${formatMessage(consoleMessages.removeAria, { name: item.label })} @click=${() => view.removeSaved(item)}>${icon('x')}<span class="vh">${formatMessage(consoleMessages.removeConfirm)}</span></button>
            </li>`)}</ul>`}
    </section>
  </section>`
}

export function renderCard(view: MainView, card: ConsoleOverviewCard): TemplateResult {
  const { formatMessage } = view
  const kind = describeFigure(card)
  const figure = figureText(kind, formatMessage, (n) => view.formatNumber(n))
  const stamp = freshness(card.asOf)
  const target = card.view
  const symbol = view.permitted.find((item) => item.id === target)?.icon ?? 'activity'
  const label = target
    ? html`<button class="tile-link" type="button" @click=${() => view.navigate(target, sanitizeParams(card.params))}>${card.label}</button>`
    : html`<strong class="tile-title">${card.label}</strong>`
  return html`<li class=${classMap({ tile: true, linked: target !== undefined, [`fig-${kind.kind}`]: true })}>
    <div class="tile-top">
      <span class="tile-icon">${icon(symbol)}</span>
      ${label}
      ${card.refreshable && card.status !== 'loading'
        ? html`<button class="tile-refresh" type="button" aria-label=${formatMessage(consoleMessages.refreshAria, { name: card.label })} @click=${() => view.fire('vertique-overview-refresh', { id: card.id })}>${icon('refresh-cw')}<span class="vh">${formatMessage(consoleMessages.refresh)}</span></button>`
        : nothing}
    </div>
    <div class="figure"><strong>${figure.value}</strong><span>${figure.basis}</span></div>
    ${card.note ? html`<p class="note">${card.note}</p>` : nothing}
    <div class="tile-foot">
      <span class="fresh">${icon('clock')}${stamp === undefined ? formatMessage(consoleMessages.freshUnknown) : formatMessage(consoleMessages.freshAt, { time: view.date(stamp) })}</span>
      ${target ? html`<span class="tile-go">${icon('arrow-right')}</span>` : nothing}
    </div>
  </li>`
}
