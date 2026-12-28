// The shop: the example's own data and its in-memory "server".
//
// Vertique never owns this part. A real application replaces `createShopServer` with a handler that
// calls its API: it adds the credentials, picks the origin and returns the raw status and text. The views
// only ever see the `RequestHandler` shape from `@vertique/ui-core/transport`.
//
// The server checks the caller's actions again on every request. Hiding a button is a convenience;
// this check is the access control. Switch the role in the example and try to reach a hidden action
// to see a refusal (HTTP 403) come back from here, not from the interface.

import type { RawRequest, RawResponse, RequestHandler } from '@vertique/ui-core/transport'

/** The shop's own actions. They are the application's to name; Vertique only compares the strings. */
export const SHOP = {
  read: 'shop.returns.read',
  approve: 'shop.returns.approve',
  create: 'shop.returns.create'
} as const

export type ReturnStatus = 'REQUESTED' | 'APPROVED'

// A type alias, not an interface: a table row is a plain record, and only an alias is assignable to one.
export type ReturnRecord = {
  readonly id: string
  readonly customer: string
  readonly item: string
  readonly status: ReturnStatus
  /** A decimal string, so the amount stays exact on its way through JSON. */
  readonly amount: string
  readonly currency: string
}

/** The page the list route answers. The cursor is opaque: only the server reads it. */
export interface ReturnPage {
  readonly items: readonly ReturnRecord[]
  readonly nextCursor?: string
}

export interface NewReturn {
  readonly customer: string
  readonly item: string
  readonly amount: string
  readonly currency: string
}

export type Role = 'clerk' | 'manager'

/** What each role may do. The application decides; the server enforces. */
export const ROLES: Readonly<Record<Role, readonly string[]>> = {
  clerk: [SHOP.read, SHOP.create],
  manager: [SHOP.read, SHOP.create, SHOP.approve]
}

const SEED: readonly ReturnRecord[] = [
  { id: 'r-1001', customer: 'Aino Salmi', item: 'Trail jacket, size M', status: 'REQUESTED', amount: '129.90', currency: 'EUR' },
  { id: 'r-1002', customer: 'Tomas Eklund', item: 'Wool socks, 3 pack', status: 'REQUESTED', amount: '24.00', currency: 'EUR' },
  { id: 'r-1003', customer: 'Sana Rahimi', item: 'Camp stove', status: 'APPROVED', amount: '89.50', currency: 'EUR' },
  { id: 'r-1004', customer: 'Eero Laine', item: 'Headlamp', status: 'REQUESTED', amount: '45.00', currency: 'EUR' },
  { id: 'r-1005', customer: 'Mina Okafor', item: 'Rain shell, size S', status: 'APPROVED', amount: '159.00', currency: 'EUR' },
  { id: 'r-1006', customer: 'Jonas Berg', item: 'Sleeping bag liner', status: 'REQUESTED', amount: '39.90', currency: 'EUR' },
  { id: 'r-1007', customer: 'Lea Virtanen', item: 'Trekking poles', status: 'REQUESTED', amount: '72.00', currency: 'EUR' }
]

const PAGE_SIZE = 3
const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/
const CURRENCY = /^[A-Z]{3}$/

export interface ShopServerOptions {
  /** The actions the signed-in person holds right now. Read on every request. */
  readonly actions: () => ReadonlySet<string>
  /** Milliseconds each answer takes. Zero answers on the next microtask. */
  readonly latencyMs?: number
}

export interface ShopServer {
  /** Answers each request under the actions `options.actions()` returns at that moment. */
  readonly request: RequestHandler
  /** Answers under a fixed set of actions: several people sharing one shop, as in a real deployment. */
  as(allowed: ReadonlySet<string>): RequestHandler
  /** The rows as the server holds them. For tests and the "reset" control. */
  readonly rows: () => readonly ReturnRecord[]
  reset(): void
}

function json(status: number, body: unknown): RawResponse {
  return { status, text: JSON.stringify(body), contentType: 'application/json' }
}

function problem(status: number, code: string, extra: Record<string, unknown> = {}): RawResponse {
  return { status, text: JSON.stringify({ code, ...extra }), contentType: 'application/problem+json' }
}

function wait(ms: number, signal: RawRequest['signal']): Promise<void> {
  return new Promise((resolve) => {
    if (ms <= 0 || signal?.aborted === true) return resolve()
    setTimeout(resolve, ms)
  })
}

/** An opaque cursor. A real server signs or stores it; the client never looks inside. */
function encodeCursor(offset: number): string {
  return btoa(`offset:${offset}`)
}

function decodeCursor(cursor: string | null): number | undefined {
  if (cursor === null || cursor === '') return 0
  try {
    const match = /^offset:(\d{1,6})$/.exec(atob(cursor))
    return match === null ? undefined : Number(match[1])
  } catch {
    return undefined
  }
}

export function createShopServer(options: ShopServerOptions): ShopServer {
  let rows: ReturnRecord[] = SEED.map((row) => ({ ...row }))
  let sequence = 1008

  const handle = async (raw: RawRequest, allowed: ReadonlySet<string>): Promise<RawResponse> => {
    await wait(options.latencyMs ?? 0, raw.signal)
    const url = new URL(raw.path, 'http://shop.invalid')
    const path = url.pathname

    if (raw.method === 'GET' && path === '/shop/returns') {
      if (!allowed.has(SHOP.read)) return problem(403, 'FORBIDDEN')
      const offset = decodeCursor(url.searchParams.get('cursor'))
      if (offset === undefined) return problem(400, 'INVALID_CURSOR')
      const status = url.searchParams.get('status')
      const matching = rows.filter((row) => status === null || status === '' || row.status === status)
      const items = matching.slice(offset, offset + PAGE_SIZE)
      const next = offset + PAGE_SIZE
      const page: ReturnPage = next < matching.length ? { items, nextCursor: encodeCursor(next) } : { items }
      return json(200, page)
    }

    if (raw.method === 'POST' && path === '/shop/returns') {
      if (!allowed.has(SHOP.create)) return problem(403, 'FORBIDDEN')
      let body: Partial<NewReturn>
      try {
        body = JSON.parse(raw.body ?? '') as Partial<NewReturn>
      } catch {
        return problem(400, 'INVALID_BODY')
      }
      // The same problem document a real API sends: a pointer into the body, a type and its arguments.
      const errors: { pointer: string; type: string; args?: Record<string, string> }[] = []
      if (typeof body.customer !== 'string' || body.customer.trim() === '') errors.push({ pointer: '/customer', type: 'required' })
      if (typeof body.item !== 'string' || body.item.trim() === '') errors.push({ pointer: '/item', type: 'required' })
      if (typeof body.amount !== 'string' || !AMOUNT.test(body.amount) || Number(body.amount) <= 0) errors.push({ pointer: '/amount', type: 'format', args: { format: 'decimal' } })
      if (typeof body.currency !== 'string' || !CURRENCY.test(body.currency)) errors.push({ pointer: '/currency', type: 'enum' })
      if (errors.length > 0) return problem(422, 'VALIDATION_FAILED', { errors })
      const created: ReturnRecord = {
        id: `r-${sequence++}`,
        customer: (body.customer as string).trim(),
        item: (body.item as string).trim(),
        status: 'REQUESTED',
        amount: body.amount as string,
        currency: body.currency as string
      }
      rows = [...rows, created]
      return json(201, created)
    }

    const approve = /^\/shop\/returns\/([^/]+)\/approve$/.exec(path)
    if (raw.method === 'POST' && approve !== null) {
      if (!allowed.has(SHOP.approve)) return problem(403, 'FORBIDDEN')
      const id = decodeURIComponent(approve[1] as string)
      const found = rows.find((row) => row.id === id)
      if (found === undefined) return problem(404, 'NOT_FOUND')
      if (found.status === 'APPROVED') return problem(409, 'ALREADY_APPROVED', { currentState: 'APPROVED' })
      rows = rows.map((row) => (row.id === id ? { ...row, status: 'APPROVED' as const } : row))
      return { status: 204, text: '' }
    }

    return problem(404, 'NOT_FOUND')
  }

  return {
    request: (raw) => handle(raw, options.actions()),
    as: (allowed) => (raw) => handle(raw, allowed),
    rows: () => rows,
    reset(): void {
      rows = SEED.map((row) => ({ ...row }))
      sequence = 1008
    }
  }
}
