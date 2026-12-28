import { describe, expect, it } from 'vitest'
import { createFormElement } from '../../main/ts/index.js'

describe('form extension properties', () => {
  it.each([
    'context', 'schema', 'validate', 'render', 'constructor', '__proto__', 'x-y',
    'renderOptions', 'renderRoot', 'isUpdatePending', 'hasUpdated', 'enableUpdating',
  ])('refuses %s', key => {
    expect(() => createFormElement<Record<string, unknown>>({
      properties: [key], bind: () => ({ input: () => ({}) }),
    })).toThrow(/Invalid form property/)
  })

  it('refuses duplicate properties', () => {
    expect(() => createFormElement<{ item?: string }>({
      properties: ['item', 'item'], bind: () => ({ input: () => ({}) }),
    })).toThrow(/Invalid form property/)
  })
})
