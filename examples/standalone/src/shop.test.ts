import { describe, expect, it } from 'vitest'
import { createTransport } from '@vertique/ui-core/transport'
import type { RawRequest } from '@vertique/ui-core/transport'
import { createShopServer, ROLES, SHOP } from './shop.js'
import type { ReturnPage, ReturnRecord, Role } from './shop.js'

function shop(role: Role = 'manager') {
  const server = createShopServer({ actions: () => new Set(ROLES[role]) })
  return { server, transport: createTransport(server.request) }
}

const list = (path = '/shop/returns'): RawRequest => ({ operation: SHOP.read, method: 'GET', path })

describe('the shop server behind the transport', () => {
  it('pages with an opaque cursor and keeps the order it stores', async () => {
    const { transport } = shop()
    const first = await transport.read<ReturnPage>(list())
    expect(first.kind).toBe('ok')
    if (first.kind !== 'ok') return
    expect(first.data.items.map((row) => row.id)).toEqual(['r-1001', 'r-1002', 'r-1003'])
    const cursor = first.data.nextCursor
    expect(cursor).toBeDefined()
    const second = await transport.read<ReturnPage>(list(`/shop/returns?cursor=${encodeURIComponent(cursor as string)}`))
    expect(second.kind === 'ok' && second.data.items.map((row) => row.id)).toEqual(['r-1004', 'r-1005', 'r-1006'])
  })

  it('filters on the server, not in the client', async () => {
    const { transport } = shop()
    const result = await transport.read<ReturnPage>(list('/shop/returns?status=APPROVED'))
    expect(result.kind === 'ok' && result.data.items.every((row) => row.status === 'APPROVED')).toBe(true)
  })

  it('refuses a forged cursor', async () => {
    const { transport } = shop()
    const result = await transport.read<ReturnPage>(list('/shop/returns?cursor=forged'))
    expect(result).toMatchObject({ kind: 'problem', problem: { status: 400 } })
  })

  it('decides again on every request: a clerk cannot approve even if a button were forced', async () => {
    const { transport } = shop('clerk')
    const result = await transport.write({ operation: SHOP.approve, method: 'POST', path: '/shop/returns/r-1001/approve' }, 'applied')
    expect(result).toMatchObject({ kind: 'refused', problem: { status: 403, code: 'FORBIDDEN' } })
  })

  it('approves once; a second approval is a conflict that names the current state', async () => {
    const { server, transport } = shop()
    const approve = (): Promise<unknown> =>
      transport.write({ operation: SHOP.approve, method: 'POST', path: '/shop/returns/r-1001/approve' }, 'applied')
    expect(await approve()).toMatchObject({ kind: 'applied' })
    expect(await approve()).toMatchObject({ kind: 'refused', problem: { status: 409, currentState: 'APPROVED' } })
    expect(server.rows().find((row) => row.id === 'r-1001')?.status).toBe('APPROVED')
  })

  it('answers field problems in the shape the form understands', async () => {
    const { transport } = shop()
    const result = await transport.write(
      { operation: SHOP.create, method: 'POST', path: '/shop/returns', body: JSON.stringify({ customer: '', item: 'x', amount: 'abc', currency: 'EUR' }) },
      'applied'
    )
    expect(result).toMatchObject({ kind: 'refused', problem: { status: 422 } })
    if (result.kind !== 'refused') return
    expect(result.problem.errors).toEqual([
      { pointer: '/customer', type: 'required' },
      { pointer: '/amount', type: 'format', args: { format: 'decimal' } }
    ])
  })

  it('creates a return with an exact decimal amount', async () => {
    const { transport } = shop()
    const result = await transport.write<ReturnRecord>(
      { operation: SHOP.create, method: 'POST', path: '/shop/returns', body: JSON.stringify({ customer: 'Kai', item: 'Tent', amount: '199.90', currency: 'EUR' }) },
      'applied'
    )
    expect(result).toMatchObject({ kind: 'applied', data: { id: 'r-1008', amount: '199.90', status: 'REQUESTED' } })
  })
})
