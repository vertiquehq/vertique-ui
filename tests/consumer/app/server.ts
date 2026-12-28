// The consumer's own request handler: the one place a host decides origin, prefix and credentials.
// It sends plain same-origin requests under the page's mount prefix and returns the raw outcome.

import type { RawRequest, RawResponse, RequestHandler } from '@vertique/ui-core/transport'

export interface Seen {
  readonly operation: string
  readonly method: string
  readonly path: string
  readonly body?: string
}

export function createRequestHandler(apiBase: string, seen: Seen[]): RequestHandler {
  return async (request: RawRequest): Promise<RawResponse> => {
    seen.push({ operation: request.operation, method: request.method, path: request.path, ...(request.body === undefined ? {} : { body: request.body }) })
    const init: RequestInit = { method: request.method, headers: { ...request.headers }, credentials: 'same-origin', redirect: 'error' }
    if (request.body !== undefined) init.body = request.body
    const response = await fetch(apiBase + request.path.replace(/^\//, ''), init)
    return { status: response.status, text: await response.text(), contentType: response.headers.get('content-type') ?? '' }
  }
}
