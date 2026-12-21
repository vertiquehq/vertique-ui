import { describe, expect, it } from 'vitest'
import type { ReactiveController, ReactiveControllerHost } from 'lit'
import { TableModel } from '../../main/ts/table-model.js'

/** A Lit host in miniature: it runs a controller's lifecycle the way an element would. */
class FakeHost implements ReactiveControllerHost {
  readonly controllers: ReactiveController[] = []
  updates = 0
  readonly updateComplete = Promise.resolve(true)
  addController(controller: ReactiveController): void { this.controllers.push(controller) }
  removeController(controller: ReactiveController): void { this.controllers.splice(this.controllers.indexOf(controller), 1) }
  requestUpdate(): void { this.updates += 1 }
  connect(): void { this.controllers.forEach((controller) => controller.hostConnected?.()) }
  committed(): void { this.controllers.forEach((controller) => controller.hostUpdated?.()) }
  disconnect(): void { this.controllers.forEach((controller) => controller.hostDisconnected?.()) }
}

interface Item { readonly key: string; readonly name: string }
type Id = 'name' | 'size' | 'owner' | 'kind'

const COLUMNS = [{ id: 'name', alwaysShown: true }, { id: 'size' }, { id: 'owner' }, { id: 'kind' }] as const
const item = (key: string, name = key): Item => ({ key, name })

function setup(shown: readonly Id[] = ['size']) {
  const host = new FakeHost()
  host.connect()
  const model = new TableModel<Item, Id>(host, { columns: COLUMNS, shown, rowId: (row) => row.key })
  return { host, model }
}

describe('table model columns', () => {
  it('shows the always-shown column plus the chosen ones, in column order', () => {
    const { model } = setup(['kind', 'size'])
    expect(model.view([item('a')]).columns).toEqual(['name', 'size', 'kind'])
  })

  it('draws, for each row, exactly the cells of the shown columns', () => {
    const { model } = setup()
    const view = model.view([item('a'), item('b')])
    expect(view.rows.map((row) => row.cells)).toEqual([view.columns, view.columns])
  })

  it('reports the initial choice before the first render', () => {
    const { model } = setup()
    expect(model.isShown('size')).toBe(true)
    expect(model.isShown('owner')).toBe(false)
    expect(model.shownIds()).toEqual(['name', 'size'])
  })

  it('shows and hides a column, asks the host to render and keeps the choice across renders', () => {
    const { host, model } = setup()
    const rows = [item('a')]
    model.view(rows)
    const before = host.updates
    model.setShown('owner', true)
    model.setShown('size', false)
    expect(host.updates).toBeGreaterThan(before)
    expect(model.shownIds()).toEqual(['name', 'owner'])
    expect(model.view(rows).columns).toEqual(['name', 'owner'])
    host.committed()
    expect(model.view([item('a'), item('b')]).columns).toEqual(['name', 'owner'])
  })

  it('never hides an always-shown column and reports that it cannot be hidden', () => {
    const { model } = setup([])
    model.view([item('a')])
    model.setShown('name', false)
    expect(model.view([item('a')]).columns).toEqual(['name'])
    expect(model.canHide('name')).toBe(false)
    expect(model.canHide('size')).toBe(true)
  })

  it('ignores unknown ids in the initial choice and ignores a request before the first render', () => {
    const host = new FakeHost()
    const model = new TableModel<Item, string>(host, { columns: COLUMNS, shown: ['missing', 'size'], rowId: (row) => row.key })
    model.setShown('owner', true)
    expect(model.isShown('owner')).toBe(false)
    expect(model.view([]).columns).toEqual(['name', 'size'])
    expect(model.canHide('missing')).toBe(false)
  })

  it('replaces the columns and starts again from the new initial choice', () => {
    const host = new FakeHost()
    const model = new TableModel<Item, string>(host, { columns: COLUMNS, shown: ['size'], rowId: (row) => row.key })
    model.view([item('a')])
    model.setShown('owner', true)
    model.reconfigure({ columns: [{ id: 'title', alwaysShown: true }, { id: 'when' }, { id: 'where' }], shown: ['where'], rowId: (row) => row.key })
    expect(model.view([item('a')]).columns).toEqual(['title', 'where'])
    expect(model.isShown('owner')).toBe(false)
  })
})

describe('table model rows', () => {
  it('keys each row by the identity it is given', () => {
    const { model } = setup()
    expect(model.view([item('x'), item('y')]).rows.map((row) => row.id)).toEqual(['x', 'y'])
  })

  it('keeps the order of the input and does not sort, even when the data sort the other way', () => {
    const { model } = setup()
    const rows = [item('c', 'z'), item('a', 'a'), item('b', 'm')]
    expect(model.view(rows).rows.map((row) => row.id)).toEqual(['c', 'a', 'b'])
    expect(model.view([...rows].reverse()).rows.map((row) => row.id)).toEqual(['b', 'a', 'c'])
  })

  it('returns every row it was given: no page slice and no client filter', () => {
    const { model } = setup()
    const rows = Array.from({ length: 120 }, (_, index) => item(`row-${index}`))
    expect(model.view(rows).rows.map((row) => row.id)).toEqual(rows.map((row) => row.key))
  })

  it('exposes the very row object it was given', () => {
    const { model } = setup()
    const first = item('a')
    expect(model.view([first]).rows[0]!.item).toBe(first)
  })

  it('follows a replaced row in place and drops a removed row', () => {
    const { model } = setup()
    model.view([item('a'), item('b', 'old')])
    const view = model.view([item('a'), item('b', 'new')])
    expect(view.rows.map((row) => row.id)).toEqual(['a', 'b'])
    expect(view.rows[1]!.item.name).toBe('new')
    expect(model.view([item('b')]).rows.map((row) => row.id)).toEqual(['b'])
  })

  it('gives an empty list no rows but still the headers', () => {
    const { model } = setup()
    const view = model.view([])
    expect(view.rows).toEqual([])
    expect(view.columns).toEqual(['name', 'size'])
  })
})

describe('table model rendering and lifecycle', () => {
  it('does not ask the host to render again because it rendered', () => {
    const { host, model } = setup()
    const before = host.updates
    const rows = [item('a'), item('b')]
    for (let pass = 0; pass < 4; pass += 1) {
      model.view(pass % 2 === 0 ? rows : [...rows, item('c')])
      host.committed()
    }
    expect(host.updates).toBe(before)
  })

  it('asks for exactly the renders a column change needs', () => {
    const { host, model } = setup()
    model.view([item('a')])
    host.committed()
    const before = host.updates
    model.setShown('owner', true)
    const afterChange = host.updates
    expect(afterChange).toBeGreaterThan(before)
    model.view([item('a')])
    host.committed()
    expect(host.updates).toBe(afterChange)
  })

  it('stops asking the host to render once the host disconnects', () => {
    const { host, model } = setup()
    model.view([item('a')])
    host.disconnect()
    const before = host.updates
    model.setShown('owner', true)
    expect(host.updates).toBe(before)
  })
})
