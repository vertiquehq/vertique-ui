// A server-side consumer of the packed transport. It compiles with no DOM declarations and runs with
// no DOM, no custom element registry and no Lit in the project.

import {
  CLIENT_REQUEST_REFUSED, createTransport, decimal, parseJson, query, segment, stringifyJson,
  type RawRequest, type RawResponse
} from '@vertique/ui-core/transport'

const ambient = globalThis as Record<string, unknown>
for (const name of ['window', 'document', 'customElements', 'HTMLElement']) {
  if (ambient[name] !== undefined) throw new Error('The headless check needs a runtime without ' + name)
}

function equal(actual: unknown, expected: unknown, what: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(what + ': expected ' + JSON.stringify(expected) + ' but got ' + JSON.stringify(actual))
  }
}

const sent: RawRequest[] = []
let reply: RawResponse = { status: 200, text: '{"items":[{"id":"7"}]}', contentType: 'application/json' }
const transport = createTransport(async request => { sent.push(request); return reply })

// A read validates, sends once and decodes.
const path = '/items/' + segment('a b/c') + query({ status: 'open', limit: 5, skip: undefined })
equal(path, '/items/a%20b%2Fc?status=open&limit=5', 'path building')
const read = await transport.read<{ items: { id: string }[] }>({ operation: 'items.list', method: 'GET', path })
equal(read, { kind: 'ok', data: { items: [{ id: '7' }] } }, 'a successful read')
equal(sent.length, 1, 'one dispatch per read')
equal(sent[0]?.headers?.accept, 'application/json, application/problem+json', 'default accept header')

// A request that must not leave is refused before the handler runs.
const refusedRead = await transport.read({ operation: 'items.list', method: 'GET', path, headers: { Authorization: 'Bearer x' } })
equal(refusedRead, { kind: 'failed', reason: 'invalid' }, 'a forbidden header on a read')
const refusedWrite = await transport.write({ operation: 'items.create', method: 'POST', path: '//elsewhere.example/x', body: '{}' }, 'applied')
equal(refusedWrite, { kind: 'refused', problem: { status: CLIENT_REQUEST_REFUSED } }, 'a path that would change origin')
equal(sent.length, 1, 'nothing was dispatched for a refused request')

// A failure the server reports is a problem, and a write the server cannot confirm is unknown.
reply = { status: 403, text: '{"title":"Forbidden","status":403}', contentType: 'application/problem+json' }
const denied = await transport.read({ operation: 'items.list', method: 'GET', path })
equal(denied.kind, 'problem', 'a denied read')
reply = { status: 503, text: '', contentType: 'application/json' }
const unsure = await transport.write({ operation: 'items.create', method: 'POST', path: '/items', body: '{}' }, 'applied')
equal(unsure.kind, 'unknown', 'a write that failed on the server')

// Integers beyond a double stay exact in both directions.
const big = parseJson('{"id":9223372036854775807}') as { id: string }
equal(big.id, '9223372036854775807', 'a large integer read')
equal(decimal(10n), '10', 'a bigint identifier')
equal(stringifyJson({ id: 12n }), '{"id":12}', 'a bigint written as an integer token')
