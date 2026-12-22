// The navigation rail: brand, destinations, saved views and the signed-in user, plus the drawer Tab trap.

import { html, nothing, svg, type TemplateResult } from 'lit'
import type { FormatMessage, ViewDescriptor } from '@vertique/ui-core'
import { icon } from '@vertique/ui-components'
import { paramsEqual, sanitizeParams, type Params } from './routing.js'
import { visibleSavedViews } from './saved-views.js'
import type { ConsoleSavedView } from './types.js'
import { OVERVIEW_ID, groupViews, initials } from './views.js'
import { consoleMessages } from './messages.js'

const NO_PARAMS: Params = Object.freeze({})

/** Brand mark: three facets of a V. Filled from the primary token in the console stylesheet. */
const mark = svg`<svg class="mark" viewBox="0 0 96 126" aria-hidden="true" focusable="false">
  <polygon class="left" points="6,42 30,32 30,110.57 6,90"/>
  <polygon class="middle" points="36,18 60,18 60,115.71 48,126 36,115.71"/>
  <polygon class="right" points="66,0 90,0 90,90 66,110.57"/>
</svg>`

/** What the rail reads from the console and the actions it may ask for. */
export interface RailView {
  formatMessage: FormatMessage
  readonly userName: string | undefined
  /** The id of the selected destination, if there is one. */
  readonly selectedId: string | undefined
  readonly params: Params
  readonly permitted: readonly ViewDescriptor[]
  readonly permittedIds: ReadonlySet<string>
  readonly saved: readonly ConsoleSavedView[]
  hrefFor(id: string, params?: Params): string | undefined
  navigate(id: string, params?: Params): void
  closeDrawer(): void
}

function renderNavItem(
  view: RailView, id: string, label: string, iconName: string | undefined, params: Params = NO_PARAMS, saved = false
): TemplateResult {
  const here = view.selectedId === id
  const current = saved ? here && Object.keys(params).length > 0 && paramsEqual(params, view.params) : here
  const href = view.hrefFor(id, params)
  const body = html`${iconName ? icon(iconName) : nothing}<span class="nav-label">${label}</span>`
  const ariaCurrent = current ? 'page' : nothing
  return href
    ? html`<li><a class="nav-item" href=${href} title=${label} aria-current=${ariaCurrent} @click=${(event: MouseEvent) => onNavClick(view, event, id, params)}>${body}</a></li>`
    : html`<li><button class="nav-item" type="button" title=${label} aria-current=${ariaCurrent} @click=${() => view.navigate(id, params)}>${body}</button></li>`
}

function onNavClick(view: RailView, event: MouseEvent, id: string, params: Params): void {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  view.navigate(id, params)
}

export function renderNav(view: RailView): TemplateResult {
  const saved = visibleSavedViews(view.saved, view.permittedIds)
  return html`<nav class="rail-nav" aria-label=${view.formatMessage(consoleMessages.nav)}>
    <ul>${renderNavItem(view, OVERVIEW_ID, view.formatMessage(consoleMessages.overview), 'layers')}</ul>
    ${groupViews(view.permitted).map((group) => html`
      ${group.group ? html`<h3>${group.group}</h3>` : nothing}
      <ul>${group.views.map((item) => renderNavItem(view, item.id, item.label, item.icon))}</ul>`)}
    ${saved.length > 0 ? html`<h3>${view.formatMessage(consoleMessages.saved)}</h3>
      <ul>${saved.map((item) => renderNavItem(view, item.view, item.label, 'funnel', sanitizeParams(item.params), true))}</ul>` : nothing}
  </nav>`
}

export function renderBrand(view: RailView): TemplateResult {
  return html`<div class="brand">
    <slot name="brand-icon">${mark}</slot>
    <span class="wordmark"><slot name="brand">Vertique<small>${view.formatMessage(consoleMessages.product)}</small></slot></span>
    <button class="icon-btn rail-close" type="button" aria-label=${view.formatMessage(consoleMessages.navClose)} @click=${() => view.closeDrawer()}>${icon('x')}</button>
  </div>`
}

export function renderUser(view: RailView): TemplateResult {
  const letters = initials(view.userName)
  return html`<div class="user">
    <slot name="user">
      <span class="avatar" aria-hidden="true">${letters || icon('user')}</span>
      ${view.userName ? html`<span class="user-name">${view.userName}</span>` : nothing}
    </slot>
  </div>`
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

/** Keeps Tab inside the open drawer, including slotted host controls. */
export function trapTab(event: KeyboardEvent, rail: HTMLElement, active: Element | null): void {
  const found: HTMLElement[] = [...rail.querySelectorAll<HTMLElement>(FOCUSABLE)]
  for (const slot of rail.querySelectorAll<HTMLSlotElement>('slot')) {
    for (const node of slot.assignedElements({ flatten: true })) {
      if (node.matches(FOCUSABLE)) found.push(node as HTMLElement)
      found.push(...node.querySelectorAll<HTMLElement>(FOCUSABLE))
    }
  }
  const first = found[0]
  const last = found[found.length - 1]
  if (!first || !last) return
  if (event.shiftKey && (active === first || !rail.contains(active) && !found.includes(active as HTMLElement))) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
}
