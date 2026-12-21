// <shop-returns>: a view the application wrote, built only on public exports.
//
//   @vertique/ui-core        defineElement, UiContext, the transport helpers
//   @vertique/ui-components  withUiContext (context lifecycle), sharedStyles, confirmAction
//   @vertique/ui-table       <vertique-table>
//
// The table shows the rows in the order the shop sent them and reports what the person did. This
// element owns everything else: the request, the cursors, the permissions and the cleanup.
//
// It renders with Lit, which is the application's choice: withUiContext works on any custom element,
// and the second argument says how this element redraws.

import { css, html, LitElement, nothing } from 'lit'
import { defineElement } from '@vertique/ui-core'
import type { UiContext } from '@vertique/ui-core'
import { query, segment } from '@vertique/ui-core/transport'
import { confirmAction, sharedStyles, withUiContext } from '@vertique/ui-components'
import { registerTable } from '@vertique/ui-table'
import type {
  TableColumn,
  TableFilter,
  TableFilterDetail,
  TablePageDetail,
  TableRow,
  TableRowSelectedDetail
} from '@vertique/ui-table'
import { SHOP } from './shop.js'
import type { ReturnPage, ReturnRecord } from './shop.js'

export const RETURNS_TAG = 'shop-returns'

/** Detail of `shop-return-selected`: the person chose a row, or closed the detail with `null`. */
export interface ReturnSelectedDetail {
  readonly returnId: string | null
}

/** The element as a host sees it: properties in, one typed event out. No library type appears here. */
export interface ShopReturnsElement extends HTMLElement {
  context?: UiContext
  /** The selected return. Setting it, for example from a route, raises no event. */
  returnId?: string
}

declare global {
  interface HTMLElementTagNameMap {
    'shop-returns': ShopReturnsElement
  }
}

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'loading' }
  | { readonly kind: 'ready' }
  | { readonly kind: 'denied' }
  | { readonly kind: 'failed'; readonly status: number | undefined }

const NOTHING_FOUND = 'No returns match.'

class ShopReturns extends withUiContext(LitElement, host => host.requestUpdate()) {
  static override styles = [...sharedStyles(), css`
    :host { display: block; }
    .detail-actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-block-start: 0.75rem; }
    dl.facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; margin: 0; }
    dl.facts dt { color: var(--vq-muted); }
    dl.facts dd { margin: 0; }
  `]

  static override properties = {
    context: { attribute: false, noAccessor: true },
    returnId: { attribute: false },
    phase: { state: true },
    rows: { state: true },
    notice: { state: true },
    status: { state: true },
    hasNext: { state: true },
    hasPrevious: { state: true }
  }

  declare returnId: string | undefined
  declare phase: Phase
  declare rows: readonly ReturnRecord[]
  declare notice: string
  declare status: string
  declare hasNext: boolean
  declare hasPrevious: boolean

  /** The cursor of every page the person has seen. The server issues them; this element only replays them. */
  #cursors: (string | undefined)[] = [undefined]
  #index = 0
  #nextCursor: string | undefined

  constructor() {
    super()
    this.phase = { kind: 'idle' }
    this.rows = []
    this.notice = ''
    this.status = ''
    this.hasNext = false
    this.hasPrevious = false
  }

  protected override onContextChanged(): void {
    // A new or disposed context discards everything the old one produced.
    this.rows = []
    this.notice = ''
    this.#cursors = [undefined]
    this.#index = 0
    this.#nextCursor = undefined
    this.hasNext = this.hasPrevious = false
    const context = this.context
    if (context === undefined || context.signal.aborted) {
      this.phase = { kind: 'idle' }
      return
    }
    if (!this.can(SHOP.read)) {
      this.phase = { kind: 'denied' }
      return
    }
    void this.#load()
  }

  protected override onInvalidated(key: string): void {
    // The host (or another view) says access to returns changed: show nothing until a fresh read succeeds.
    if (key === 'returns' || key.startsWith('returns:')) {
      this.rows = []
      this.phase = { kind: 'denied' }
    }
  }

  async #load(): Promise<void> {
    const context = this.context
    if (context === undefined) return
    // A newer request, a new context or leaving the page makes this ticket stale; nothing is applied then.
    const ticket = this.ticket('list', 'returns')
    this.phase = { kind: 'loading' }
    const result = await context.transport.read<ReturnPage>({
      operation: SHOP.read,
      method: 'GET',
      path: `/shop/returns${query({ cursor: this.#cursors[this.#index], status: this.status || undefined })}`,
      signal: ticket.signal
    })
    if (!ticket.current()) return
    if (result.kind === 'ok') {
      this.rows = result.data.items
      this.#nextCursor = result.data.nextCursor
      this.hasNext = result.data.nextCursor !== undefined
      this.hasPrevious = this.#index > 0
      this.phase = { kind: 'ready' }
    } else if (result.kind === 'problem' && (result.problem.status === 403 || result.problem.status === 404)) {
      this.rows = []
      this.phase = { kind: 'denied' }
      // Tell every other view on this context, so none of them keeps showing what was just refused.
      context.invalidate('returns')
    } else if (result.kind === 'failed' && result.reason === 'cancelled') {
      this.phase = { kind: 'idle' }
    } else {
      this.phase = { kind: 'failed', status: result.kind === 'problem' ? result.problem.status : undefined }
    }
  }

  #filter(event: CustomEvent<TableFilterDetail>): void {
    this.status = event.detail.values['status'] ?? ''
    this.#cursors = [undefined]
    this.#index = 0
    void this.#load()
  }

  #page(event: CustomEvent<TablePageDetail>): void {
    if (event.detail.direction === 'next' && this.#nextCursor !== undefined) {
      this.#cursors = [...this.#cursors.slice(0, this.#index + 1), this.#nextCursor]
      this.#index += 1
    } else if (event.detail.direction === 'previous' && this.#index > 0) {
      this.#index -= 1
    } else {
      return
    }
    void this.#load()
  }

  #select(event: CustomEvent<TableRowSelectedDetail>): void {
    // One minimal, bubbling event. The console (or any host router) decides what it means.
    this.emit('shop-return-selected', { returnId: event.detail.rowId } satisfies ReturnSelectedDetail)
  }

  #close(): void {
    this.emit('shop-return-selected', { returnId: null } satisfies ReturnSelectedDetail)
  }

  async #approve(record: ReturnRecord, invoker: HTMLElement): Promise<void> {
    const context = this.context
    if (context === undefined) return
    const confirmed = await confirmAction(invoker, {
      title: this.t('shop.approve.title', 'Approve this return?'),
      description: this.t('shop.approve.description', '{customer} will be refunded {amount} {currency}.', {
        customer: record.customer,
        amount: record.amount,
        currency: record.currency
      }),
      confirm: this.t('shop.approve.confirm', 'Approve'),
      cancel: this.t('shop.approve.cancel', 'Cancel')
    })
    // One command per return across every view on this context.
    if (!confirmed || context !== this.context || !context.begin(`return:${record.id}`)) return
    this.requestUpdate()
    try {
      const result = await context.transport.write(
        { operation: SHOP.approve, method: 'POST', path: `/shop/returns/${segment(record.id)}/approve` },
        'applied'
      )
      if (context !== this.context) return
      if (result.kind === 'applied') {
        this.notice = this.t('shop.approve.done', 'Return {id} approved.', { id: record.id })
        await this.#load()
      } else if (result.kind === 'refused') {
        this.notice = this.t('shop.approve.refused', 'The shop did not approve return {id}.', { id: record.id })
        if (result.problem.status === 403 || result.problem.status === 404) context.invalidate(`returns:${record.id}`)
        else await this.#load() // for example a conflict: show the row as it is now
      } else {
        // The answer was lost. Never repeat the write blindly: read the state and let the person decide.
        this.notice = this.t('shop.approve.unknown', 'The outcome of return {id} is unknown. The list was reloaded.', { id: record.id })
        await this.#load()
      }
    } finally {
      context.end(`return:${record.id}`)
      this.requestUpdate()
    }
  }

  #columns(): readonly TableColumn[] {
    return [
      { id: 'item', label: this.t('shop.col.item', 'Item'), alwaysShown: true },
      { id: 'customer', label: this.t('shop.col.customer', 'Customer') },
      {
        id: 'amount',
        label: this.t('shop.col.amount', 'Amount'),
        numeric: true,
        // The amount is an exact decimal string: show it as the shop sent it.
        cell: (row: TableRow) => `${String(row['amount'])} ${String(row['currency'])}`
      },
      {
        id: 'status',
        label: this.t('shop.col.status', 'Status'),
        cell: (row: TableRow) => (row['status'] === 'APPROVED' ? this.t('shop.status.approved', 'Approved') : this.t('shop.status.requested', 'Requested'))
      }
    ]
  }

  #filters(): readonly TableFilter[] {
    return [{
      id: 'status',
      label: this.t('shop.filter.status', 'Status'),
      kind: 'select',
      options: [
        { value: 'REQUESTED', label: this.t('shop.status.requested', 'Requested') },
        { value: 'APPROVED', label: this.t('shop.status.approved', 'Approved') }
      ]
    }]
  }

  #detail(record: ReturnRecord) {
    const pending = this.context?.pending(`return:${record.id}`) ?? false
    const canApprove = this.can(SHOP.approve) && record.status === 'REQUESTED'
    return html`
      <section class="panel" aria-labelledby="detail-title">
        <div class="view-head">
          <h3 id="detail-title">${record.item}</h3>
          <button type="button" class="quiet" @click=${() => this.#close()}>${this.t('shop.detail.close', 'Close')}</button>
        </div>
        <dl class="facts">
          <dt>${this.t('shop.col.customer', 'Customer')}</dt><dd>${record.customer}</dd>
          <dt>${this.t('shop.col.amount', 'Amount')}</dt><dd>${record.amount} ${record.currency}</dd>
          <dt>${this.t('shop.col.status', 'Status')}</dt><dd>${record.status === 'APPROVED' ? this.t('shop.status.approved', 'Approved') : this.t('shop.status.requested', 'Requested')}</dd>
        </dl>
        ${canApprove ? html`
          <div class="detail-actions">
            <button type="button" class="primary" ?disabled=${pending} aria-busy=${pending ? 'true' : 'false'}
              @click=${(event: Event) => void this.#approve(record, event.currentTarget as HTMLElement)}>
              ${this.t('shop.approve.action', 'Approve return')}
            </button>
          </div>` : nothing}
      </section>`
  }

  protected override render(): unknown {
    const { phase } = this
    const selected = this.returnId === undefined ? undefined : this.rows.find((row) => row.id === this.returnId)
    return html`
      <section class="view" aria-busy=${phase.kind === 'loading' ? 'true' : 'false'}>
        <header class="view-head"><div><h2>${this.t('shop.returns.title', 'Returns')}</h2></div></header>
        <div role="status" aria-live="polite" class="muted">${this.notice}</div>
        ${phase.kind === 'denied' ? html`<p class="error" role="alert">${this.t('shop.returns.denied', 'You do not have access to returns.')}</p>` : nothing}
        ${phase.kind === 'failed' ? html`
          <p class="error" role="alert">
            ${this.t('shop.returns.failed', 'Returns could not be loaded.')}${phase.status === undefined ? '' : ` (${phase.status})`}
            <button type="button" @click=${() => void this.#load()}>${this.t('shop.returns.retry', 'Try again')}</button>
          </p>` : nothing}
        ${phase.kind === 'ready' || phase.kind === 'loading' ? html`
          <vertique-table
            .context=${this.context}
            .caption=${this.t('shop.returns.caption', 'Returns')}
            .columns=${this.#columns()}
            .rows=${this.rows}
            .filters=${this.#filters()}
            .filterValues=${this.status === '' ? {} : { status: this.status }}
            .hasNext=${this.hasNext}
            .hasPrevious=${this.hasPrevious}
            .busy=${phase.kind === 'loading'}
            .selectable=${true}
            .selectedId=${this.returnId}
            @vertique-table-filter=${(event: CustomEvent<TableFilterDetail>) => this.#filter(event)}
            @vertique-table-page=${(event: CustomEvent<TablePageDetail>) => this.#page(event)}
            @vertique-table-row-selected=${(event: CustomEvent<TableRowSelectedDetail>) => this.#select(event)}
          ></vertique-table>
          ${phase.kind === 'ready' && this.rows.length === 0 ? html`<p class="empty">${this.t('shop.returns.empty', NOTHING_FOUND)}</p>` : nothing}
          ${selected === undefined ? nothing : this.#detail(selected)}` : nothing}
      </section>`
  }
}

/** Defines `<shop-returns>`. Idempotent: the same constructor may be registered again. */
export function registerReturns(): void {
  registerTable()
  defineElement(RETURNS_TAG, ShopReturns)
}
