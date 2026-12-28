import { describe, expect, it } from 'vitest'
import { createDraft, findField, readDraft, type DraftState } from '../../main/ts/form-draft.js'
import { isExcluded, modeAt, readFieldModes, writable } from '../../main/ts/form-modes.js'
import { numberInfo } from '../../main/ts/form-number.js'
import { compileSchema, type ObjectNode } from '../../main/ts/schema-compile.js'

const EN = numberInfo(v => new Intl.NumberFormat('en-US', { useGrouping: false }).format(v))

const order = {
  type: 'object',
  required: ['tenant', 'requester', 'country', 'note', 'lines'],
  properties: {
    tenant: { type: 'string', minLength: 1 },
    requester: { type: 'string', minLength: 1 },
    country: { type: 'string', enum: ['FI', 'SE'] },
    note: { type: 'string' },
    lines: {
      type: 'array',
      items: {
        type: 'object',
        required: ['code', 'qty'],
        properties: { code: { type: 'string' }, qty: { type: 'integer', minimum: 1 } }
      }
    }
  }
}

function draftOf(values: unknown): DraftState {
  const compiled = compileSchema(order)
  expect(compiled.writable).toBe(true)
  return createDraft(compiled.root as ObjectNode, values, EN)
}

const modes = readFieldModes({
  '/tenant': 'hidden',
  '/requester': 'excluded',
  '/country': 'readonly',
  '/lines/*/code': 'readonly'
})

describe('field modes', () => {
  it('takes the strictest mode on the field or any field containing it', () => {
    const nested = readFieldModes({ '/a': 'readonly', '/a/b': 'hidden', '/a/b/c': 'editable', '/x': 'excluded', '/x/y': 'readonly' })
    expect(modeAt(nested, '/a')).toBe('readonly')
    expect(modeAt(nested, '/a/b/c')).toBe('hidden')
    expect(modeAt(nested, '/x/y')).toBe('excluded')
    expect(modeAt(nested, '/other')).toBe('editable')
    expect(modeAt(modes, '/lines/3/code')).toBe('readonly')
    expect(modeAt(modes, '/lines/3/qty')).toBe('editable')
  })

  it('treats an unknown mode as read-only and ignores the root and malformed pointers', () => {
    const read = readFieldModes({ '/a': 'hiden', '/b': 3, '': 'excluded', 'c': 'hidden', '/d~2': 'hidden' })
    expect(modeAt(read, '/a')).toBe('readonly')
    expect(modeAt(read, '/b')).toBe('readonly')
    expect(modeAt(read, '/c')).toBe('editable')
    expect([...read.keys()]).toEqual(['/a', '/b'])
    expect(readFieldModes(undefined).size).toBe(0)
  })

  it('refuses a write to a supplied field or to anything containing one', () => {
    expect(writable(modes, '/note')).toBe(true)
    expect(writable(modes, '/lines/0/qty')).toBe(true)
    expect(writable(modes, '/country')).toBe(false)
    expect(writable(modes, '/lines/0/code')).toBe(false)
    expect(writable(modes, '/lines/0')).toBe(false)
    expect(writable(modes, '/lines')).toBe(false)
    expect(writable(modes, '')).toBe(false)
    expect(writable(readFieldModes({}), '')).toBe(true)
    // An excluded field is never in the value, so writing its parent cannot replace it.
    const excludedOnly = readFieldModes({ '/a/b': 'excluded' })
    expect(writable(excludedOnly, '/a')).toBe(true)
    expect(writable(excludedOnly, '/a/b')).toBe(false)
  })

  it('submits hidden and read-only values, leaves out excluded ones and skips their required checks', () => {
    const draft = draftOf({ tenant: 't-1', requester: 'mallory', country: 'FI', note: 'ok', lines: [{ code: 'A', qty: 2 }] })
    const read = readDraft(draft, pointer => isExcluded(modes, pointer))
    expect(read.problems).toEqual([])
    expect(read.value).toEqual({ tenant: 't-1', country: 'FI', note: 'ok', lines: [{ code: 'A', qty: 2 }] })

    const missing = readDraft(draftOf({ country: 'FI', note: 'ok', lines: [] }), pointer => isExcluded(modes, pointer))
    expect(missing.problems.map(problem => problem.pointer)).toEqual(['/tenant'])
  })

  it('does not block submission on an excluded value that cannot be represented', () => {
    const draft = draftOf({ tenant: 't-1', requester: 42, country: 'FI', note: 'ok', lines: [] })
    expect(findField(draft, '/requester')?.locked).toBe('type')
    expect(readDraft(draft).blocked).toBe(true)
    const read = readDraft(draft, pointer => isExcluded(modes, pointer))
    expect(read.blocked).toBe(false)
    expect(read.problems).toEqual([])
  })
})
