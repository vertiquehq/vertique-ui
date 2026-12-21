// The "Open a return" view: a generated form for a JSON Schema.
//
// <vertique-form> edits a draft, validates it and hands back the exact value. It does not submit:
// the application sends the value, and puts what the server says about it back on the form.

import { css, html, LitElement, nothing } from 'lit'
import { defineElement, defineView } from '@vertique/ui-core'
import type { ViewDescriptor } from '@vertique/ui-core'
import type { FieldIssue } from '@vertique/ui-core/transport'
import { sharedStyles, withUiContext } from '@vertique/ui-components'
import { registerForm } from '@vertique/ui-forms'
import type { FormElement } from '@vertique/ui-forms'
import { SHOP } from './shop.js'
import type { NewReturn, ReturnRecord } from './shop.js'

/** What a return needs. The server enforces the same rules again; the form only saves a round trip. */
export const RETURN_SCHEMA = {
  type: 'object',
  required: ['customer', 'item', 'amount', 'currency'],
  properties: {
    customer: { type: 'string', title: 'Customer', minLength: 1, maxLength: 80 },
    item: { type: 'string', title: 'Item', minLength: 1, maxLength: 120 },
    // A decimal string keeps the amount exact on its way to the server.
    amount: { type: 'string', format: 'decimal', title: 'Refund amount', description: 'For example 24.90' },
    currency: { type: 'string', title: 'Currency', enum: ['EUR', 'USD', 'SEK'] }
  }
} as const

export const RETURN_HINTS = {
  '/customer': { order: 1 },
  '/item': { order: 2 },
  '/amount': { order: 3, placeholder: '24.90' },
  '/currency': { order: 4 }
} as const

class OpenReturn extends withUiContext(LitElement, host => host.requestUpdate()) {
  static override styles = [...sharedStyles(), css`
    :host { display: block; }
    .actions { margin-block-start: 1rem; }
  `]

  static override properties = {
    context: { attribute: false, noAccessor: true },
    notice: { state: true },
    sending: { state: true },
    issues: { state: true }
  }

  declare notice: string
  declare sending: boolean
  declare issues: readonly FieldIssue[] | undefined

  constructor() {
    super()
    this.notice = ''
    this.sending = false
    this.issues = undefined
  }

  protected override onContextChanged(): void {
    this.notice = ''
    this.issues = undefined
  }

  async #submit(): Promise<void> {
    const context = this.context
    const form = this.renderRoot.querySelector<FormElement>('vertique-form')
    if (context === undefined || form === null || !this.can(SHOP.create) || !context.begin('return:new')) return
    this.sending = true
    this.notice = ''
    try {
      // Client-side validation first: invalid input never leaves the page.
      const checked = await form.validate()
      if (!checked.valid) return
      const result = await context.transport.write<ReturnRecord>(
        { operation: SHOP.create, method: 'POST', path: '/shop/returns', body: JSON.stringify(checked.value as NewReturn) },
        'applied'
      )
      if (context !== this.context) return
      if (result.kind === 'applied') {
        this.issues = undefined
        form.reset()
        this.notice = this.t('shop.new.done', 'Return {id} opened.', { id: result.data.id })
      } else if (result.kind === 'refused' && result.problem.errors !== undefined) {
        // The server's field problems go back onto the form, next to the fields they belong to.
        this.issues = result.problem.errors
      } else if (result.kind === 'refused') {
        this.notice = this.t('shop.new.refused', 'The shop did not accept this return.')
      } else {
        this.notice = this.t('shop.new.unknown', 'The outcome is unknown. Check the Returns list before trying again.')
      }
    } finally {
      context.end('return:new')
      this.sending = false
    }
  }

  protected override render(): unknown {
    return html`
      <section class="view">
        <header class="view-head"><div><h2>${this.t('shop.new.title', 'Open a return')}</h2></div></header>
        <div role="status" aria-live="polite" class="muted">${this.notice}</div>
        <div>
          <vertique-form
            .context=${this.context}
            .schema=${RETURN_SCHEMA}
            .hints=${RETURN_HINTS}
            .issues=${this.issues}
            .disabled=${this.sending}
            .expected=${true}
          ></vertique-form>
          <div class="actions">
            <button type="button" class="primary" ?disabled=${this.sending} @click=${() => void this.#submit()} aria-busy=${this.sending ? 'true' : 'false'}>
              ${this.sending ? this.t('shop.new.sending', 'Sending…') : this.t('shop.new.submit', 'Open return')}
            </button>
          </div>
        </div>
        ${this.can(SHOP.approve) ? nothing : html`<p class="muted">${this.t('shop.new.hint', 'A manager approves returns after you open them.')}</p>`}
      </section>`
  }
}

export const openReturnView: ViewDescriptor = defineView({
  id: 'new-return',
  label: 'Open a return',
  requires: [SHOP.create],
  icon: 'plus',
  group: 'Shop',
  async mount(container, context, signal) {
    registerForm()
    defineElement('shop-open-return', OpenReturn)
    if (signal.aborted) return () => {}
    const element = document.createElement('shop-open-return') as OpenReturn
    element.context = context
    container.replaceChildren(element)
    return () => element.remove()
  }
})
