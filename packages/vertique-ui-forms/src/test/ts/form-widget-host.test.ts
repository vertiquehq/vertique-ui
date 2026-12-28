import { describe, expect, it } from 'vitest'
import { WidgetHost } from '../../main/ts/form-widget-host.js'
import type { FieldState, FieldWidget } from '../../main/ts/form-types.js'

function slot(id: number) {
  return { id, getAttribute: (name: string) => (name === 'data-vq-widget' ? String(id) : null), replaceChildren() {} } as unknown as HTMLElement
}
function root(slots: HTMLElement[]) {
  return { querySelectorAll: () => slots } as unknown as ParentNode
}
const state = { value: 1 } as unknown as FieldState
function widget(log: string[], over: Partial<ReturnType<FieldWidget['mount']>> = {}, mountError = false): FieldWidget {
  return {
    types: ['number'],
    mount() {
      if (mountError) throw new Error('boom')
      log.push('mount')
      return { update: () => log.push('update'), dispose: () => log.push('dispose'), focus: () => log.push('focus'), ...over }
    }
  }
}

describe('WidgetHost', () => {
  it('mounts once, updates on later renders and disposes when the placeholder goes away', () => {
    const log: string[] = []
    const host = new WidgetHost(() => log.push('failure'))
    const w = widget(log)
    const a = slot(1)
    host.begin(); host.request(1, { widget: w, state, emit: () => {} }); host.reconcile(root([a]))
    host.begin(); host.request(1, { widget: w, state, emit: () => {} }); host.reconcile(root([a]))
    expect(log).toEqual(['mount', 'update'])
    host.begin(); host.reconcile(root([]))
    expect(log).toEqual(['mount', 'update', 'dispose'])
  })
  it('remounts when the placeholder element was replaced', () => {
    const log: string[] = []
    const host = new WidgetHost(() => {})
    const w = widget(log)
    host.begin(); host.request(1, { widget: w, state, emit: () => {} }); host.reconcile(root([slot(1)]))
    host.begin(); host.request(1, { widget: w, state, emit: () => {} }); host.reconcile(root([slot(1)]))
    expect(log).toEqual(['mount', 'dispose', 'mount'])
  })
  it('isolates a widget that throws on mount and reports it once', () => {
    const log: string[] = []
    const host = new WidgetHost(id => log.push(`failure:${id}`))
    const bad = widget(log, {}, true)
    host.begin(); host.request(2, { widget: bad, state, emit: () => {} }); host.reconcile(root([slot(2)]))
    expect(host.failed(2)).toBe(true)
    expect(log).toEqual(['failure:2'])
    host.begin(); host.request(2, { widget: bad, state, emit: () => {} }); host.reconcile(root([slot(2)]))
    expect(log).toEqual(['failure:2'])
  })
  it('isolates a widget that throws on update and disposes it', () => {
    const log: string[] = []
    const host = new WidgetHost(id => log.push(`failure:${id}`))
    const w = widget(log, { update: () => { throw new Error('x') } })
    const a = slot(3)
    host.begin(); host.request(3, { widget: w, state, emit: () => {} }); host.reconcile(root([a]))
    host.begin(); host.request(3, { widget: w, state, emit: () => {} }); host.reconcile(root([a]))
    expect(host.failed(3)).toBe(true)
    expect(log).toEqual(['mount', 'dispose', 'failure:3'])
  })
  it('survives a widget that throws on dispose', () => {
    const log: string[] = []
    const host = new WidgetHost(() => {})
    const w = widget(log, { dispose: () => { throw new Error('x') } })
    host.begin(); host.request(1, { widget: w, state, emit: () => {} }); host.reconcile(root([slot(1)]))
    expect(() => host.disposeAll()).not.toThrow()
  })
  it('ignores a request whose placeholder is missing, and forgets failures on reset', () => {
    const log: string[] = []
    const host = new WidgetHost(() => {})
    host.begin(); host.request(1, { widget: widget(log), state, emit: () => {} }); host.reconcile(root([]))
    expect(log).toEqual([])
    const bad = widget(log, {}, true)
    host.begin(); host.request(1, { widget: bad, state, emit: () => {} }); host.reconcile(root([slot(1)]))
    expect(host.failed(1)).toBe(true)
    host.reset()
    expect(host.failed(1)).toBe(false)
  })
  it('focuses a mounted widget and reports when it cannot', () => {
    const log: string[] = []
    const host = new WidgetHost(() => {})
    host.begin(); host.request(1, { widget: widget(log), state, emit: () => {} }); host.reconcile(root([slot(1)]))
    expect(host.focus(1)).toBe(true)
    expect(host.focus(9)).toBe(false)
  })
})
