import { describe, expect, it } from 'vitest'
import {
  addRow,
  applyValue,
  createDraft,
  fieldPointer,
  findField,
  isDirty,
  moveRow,
  readDraft,
  removeRow,
  setMode,
  shapeMatches,
  signature,
  type DraftState
} from '../../main/ts/form-draft.js'
import { numberInfo, type NumberInfo } from '../../main/ts/form-number.js'
import { compileSchema, type ObjectNode } from '../../main/ts/schema-compile.js'
import { LIMITS } from '../../main/ts/schema-values.js'

const EN: NumberInfo = numberInfo(v => new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 3 }).format(v))
const FI: NumberInfo = numberInfo(v => new Intl.NumberFormat('fi-FI', { useGrouping: false, maximumFractionDigits: 3 }).format(v))

function draftOf(schema: unknown, values?: unknown, info: NumberInfo = EN): DraftState {
  const compiled = compileSchema(schema)
  expect(compiled.writable, JSON.stringify(compiled.problems)).toBe(true)
  return createDraft(compiled.root as ObjectNode, values, info)
}

const shipment = {
  type: 'object',
  properties: {
    outcome: { type: 'string', enum: ['express', 'standard'] },
    comment: { type: 'string', maxLength: 20 },
    amount: { type: 'number', minimum: 0 },
    count: { type: 'integer', minimum: 1, maximum: 5 },
    urgent: { type: 'boolean' },
    nickname: { type: ['string', 'null'] },
    lines: {
      type: 'array',
      items: { type: 'object', properties: { sku: { type: 'string' }, qty: { type: 'integer', minimum: 1 } }, required: ['sku', 'qty'] },
      maxItems: 3
    }
  },
  required: ['outcome', 'count']
}

function type(state: DraftState, pointer: string) {
  const field = findField(state, pointer)
  if (!field) throw new Error(`no field ${pointer}`)
  return field
}

describe('absent, empty, zero, false and null stay distinct', () => {
  it('omits optional values the user never provided', () => {
    const state = draftOf(shipment)
    const read = readDraft(state)
    expect(read.problems.map(p => `${p.pointer}:${p.type}`).sort()).toEqual(['/count:required', '/outcome:required'])
    type(state, '/outcome').text = '0'
    type(state, '/count').text = '2'
    const ok = readDraft(state)
    expect(ok.problems).toEqual([])
    expect(ok.value).toEqual({ outcome: 'express', count: 2 })
    expect(Object.keys(ok.value as object)).toEqual(['outcome', 'count'])
  })

  it('sends an empty string only when the user chose to provide a value', () => {
    const state = draftOf(shipment)
    type(state, '/outcome').text = '1'
    type(state, '/count').text = '1'
    expect(readDraft(state).value).toEqual({ outcome: 'standard', count: 1 })
    setMode(type(state, '/comment'), 'value')
    expect(readDraft(state).value).toEqual({ outcome: 'standard', count: 1, comment: '' })
    setMode(type(state, '/comment'), 'absent')
    expect(readDraft(state).value).toEqual({ outcome: 'standard', count: 1 })
  })

  it('sends zero and false as values, and null only for nullable fields', () => {
    const state = draftOf(shipment)
    type(state, '/outcome').text = '0'
    type(state, '/count').text = '1'
    setMode(type(state, '/amount'), 'value')
    type(state, '/amount').text = '0'
    setMode(type(state, '/urgent'), 'value')
    setMode(type(state, '/nickname'), 'null')
    expect(readDraft(state).value).toEqual({ outcome: 'express', count: 1, amount: 0, urgent: false, nickname: null })
    setMode(type(state, '/urgent'), 'null')
    expect(type(state, '/urgent').mode).toBe('value')
    setMode(type(state, '/count'), 'absent')
    expect(type(state, '/count').mode).toBe('value')
  })

  it('reports an empty number as required, not as zero', () => {
    const state = draftOf(shipment)
    type(state, '/outcome').text = '0'
    setMode(type(state, '/amount'), 'value')
    const problems = readDraft(state).problems.map(p => `${p.pointer}:${p.type}`)
    expect(problems).toContain('/amount:required')
    expect(problems).toContain('/count:required')
  })
})

describe('typed numeric entry', () => {
  it('explains ambiguity and does not double-report', () => {
    const state = draftOf(shipment)
    type(state, '/outcome').text = '0'
    type(state, '/count').text = '1,5'
    const problems = readDraft(state).problems.filter(p => p.pointer === '/count')
    expect(problems.map(p => p.type)).toEqual(['ambiguousNumber'])
  })
  it('enforces bounds after a clean parse', () => {
    const state = draftOf(shipment)
    type(state, '/outcome').text = '0'
    type(state, '/count').text = '9'
    expect(readDraft(state).problems).toEqual([
      expect.objectContaining({ pointer: '/count', type: 'maximum', args: { value: 5, inclusive: true } })
    ])
  })
  it('reads the entry locale captured with the text', () => {
    const state = draftOf({ type: 'object', properties: { price: { type: 'number' } }, required: ['price'] }, undefined, FI)
    type(state, '/price').text = '12,5'
    expect(readDraft(state).value).toEqual({ price: 12.5 })
    type(state, '/price').text = '12.5'
    expect(readDraft(state).problems[0].type).toBe('ambiguousNumber')
  })
  it('keeps a decimal string exact and in canonical form', () => {
    const state = draftOf({ type: 'object', properties: { amount: { type: 'string', format: 'decimal' } }, required: ['amount'] }, undefined, FI)
    type(state, '/amount').text = '842,60'
    expect(readDraft(state).value).toEqual({ amount: '842.60' })
    type(state, '/amount').text = '123456789012345678901234567890,12'
    expect(readDraft(state).value).toEqual({ amount: '123456789012345678901234567890.12' })
  })
  it('refuses unsafe integers and over-precise numbers instead of rounding', () => {
    const state = draftOf({ type: 'object', properties: { id: { type: 'integer' }, ratio: { type: 'number' } }, required: ['id', 'ratio'] })
    type(state, '/id').text = '9007199254740993'
    type(state, '/ratio').text = '0.12345678901234567'
    expect(readDraft(state).problems.map(p => p.type)).toEqual(['unsafeNumber', 'unsafeNumber'])
  })
})

describe('seeding from authorized values', () => {
  it('prefills only declared fields and drops unknown keys', () => {
    const state = draftOf(shipment, { outcome: 'standard', count: 3, comment: 'x', secret: 'must not be sent', hidden: { a: 1 } })
    expect(readDraft(state).value).toEqual({ outcome: 'standard', count: 3, comment: 'x' })
  })
  it('is not dirty until the user changes something, and is dirty again after a change back is not undone', () => {
    const state = draftOf(shipment, { outcome: 'express', count: 1 })
    expect(isDirty(state)).toBe(false)
    type(state, '/count').text = '2'
    expect(isDirty(state)).toBe(true)
    type(state, '/count').text = '1'
    expect(isDirty(state)).toBe(false)
  })
  it('blocks an integer that arrived as an unsafe decimal string', () => {
    const state = draftOf({ type: 'object', properties: { id: { type: 'integer' } } }, { id: '9007199254740993' })
    const read = readDraft(state)
    expect(read.blocked).toBe(true)
    expect(read.problems.map(p => p.type)).toContain('unsafeNumber')
  })
  it('blocks when stored rows exceed the display limit instead of dropping them silently', () => {
    const rows = Array.from({ length: LIMITS.arrayItems + 1 }, (_, i) => ({ sku: `s${i}`, qty: 1 }))
    const state = draftOf(
      { type: 'object', properties: { lines: { type: 'array', items: { type: 'object', properties: { sku: { type: 'string' } } } } } },
      { lines: rows }
    )
    expect(findField(state, '/lines')?.rows).toHaveLength(LIMITS.arrayItems)
    expect(readDraft(state).blocked).toBe(true)
  })
  it('accepts exactly the display limit without blocking', () => {
    const rows = Array.from({ length: LIMITS.arrayItems }, () => 'x')
    const state = draftOf({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } }, { tags: rows })
    expect(readDraft(state).blocked).toBe(false)
  })
  it('uses schema defaults only as a visible prefill', () => {
    const state = draftOf({ type: 'object', properties: { note: { type: 'string', default: 'hello' }, flag: { type: 'boolean', default: true } } })
    expect(readDraft(state).value).toEqual({ note: 'hello', flag: true })
  })
  it('treats a mismatching stored value as blocked rather than guessing', () => {
    const state = draftOf({ type: 'object', properties: { n: { type: 'number' } } }, { n: { nested: true } })
    expect(readDraft(state).blocked).toBe(true)
  })
})

describe('array rows have stable identity', () => {
  it('keeps row ids through reorder and removal and maps problems to the right row', () => {
    const state = draftOf(shipment)
    const lines = type(state, '/lines')
    setMode(lines, 'value')
    const a = addRow(state, lines, EN)!
    const b = addRow(state, lines, EN)!
    const c = addRow(state, lines, EN)!
    expect(addRow(state, lines, EN)).toBeUndefined()
    expect([a.id, b.id, c.id]).toEqual([...new Set([a.id, b.id, c.id])])
    a.children![0].text = 'A'
    a.children![1].text = '1'
    b.children![0].text = 'B'
    b.children![1].text = '0'
    c.children![0].text = 'C'
    c.children![1].text = '3'
    type(state, '/outcome').text = '0'
    type(state, '/count').text = '1'
    let read = readDraft(state)
    expect(read.problems.map(p => `${p.pointer}:${p.type}`)).toEqual(['/lines/1/qty:minimum'])
    expect(read.problems[0].fieldId).toBe(b.children![1].id)

    expect(moveRow(lines, b.id, -1)).toBe(true)
    read = readDraft(state)
    expect(read.problems.map(p => p.pointer)).toEqual(['/lines/0/qty'])
    expect(read.problems[0].fieldId).toBe(b.children![1].id)
    expect(fieldPointer(state, b.children![1].id)).toBe('/lines/0/qty')

    expect(removeRow(lines, a.id)).toBe(1)
    expect(lines.rows!.map(r => r.id)).toEqual([b.id, c.id])
    expect(read.value).toBeDefined()
  })
  it('does not move beyond the ends', () => {
    const state = draftOf(shipment)
    const lines = type(state, '/lines')
    const a = addRow(state, lines, EN)!
    const b = addRow(state, lines, EN)!
    expect(moveRow(lines, a.id, -1)).toBe(false)
    expect(moveRow(lines, b.id, 1)).toBe(false)
  })
  it('enforces minItems and the display cap when adding', () => {
    const state = draftOf({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' }, minItems: 2 } }, required: ['tags'] })
    expect(readDraft(state).problems.map(p => p.type)).toEqual(['minItems'])
    const tags = type(state, '/tags')
    for (let i = 0; i < LIMITS.arrayItems; i++) expect(addRow(state, tags, EN)).toBeDefined()
    expect(addRow(state, tags, EN)).toBeUndefined()
  })
  it('sends an empty required array and omits an untouched optional one', () => {
    const required = draftOf({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } }, required: ['tags'] })
    expect(readDraft(required).value).toEqual({ tags: [] })
    const optional = draftOf({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } })
    expect(readDraft(optional).value).toEqual({})
  })
  it('adding to an optional absent array turns it on', () => {
    const state = draftOf({ type: 'object', properties: { tags: { type: 'array', items: { type: 'string' } } } })
    addRow(state, type(state, '/tags'), EN)
    expect(readDraft(state).value).toEqual({ tags: [''] })
  })
})

describe('keys with special characters', () => {
  it('maps slash, tilde and dot keys to escaped pointers', () => {
    const state = draftOf({ type: 'object', properties: { 'a/b': { type: 'string', minLength: 1 }, 'c~d': { type: 'string', minLength: 1 }, 'e.f': { type: 'string', minLength: 1 } }, required: ['a/b', 'c~d', 'e.f'] })
    type(state, '/a~1b').text = ''
    const pointers = readDraft(state).problems.map(p => p.pointer)
    expect(pointers).toEqual(['/a~1b', '/c~0d', '/e.f'])
    expect(findField(state, '/c~0d')?.key).toBe('c~d')
    expect(findField(state, '/e.f')?.key).toBe('e.f')
  })
  it('keeps a member named __proto__ as data', () => {
    const state = draftOf({ type: 'object', properties: { constructor: { type: 'string' }, toString: { type: 'string' } }, required: ['constructor', 'toString'] })
    type(state, '/constructor').text = 'x'
    type(state, '/toString').text = 'y'
    const value = readDraft(state).value as Record<string, unknown>
    expect(Object.keys(value)).toEqual(['constructor', 'toString'])
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype)
  })
})

describe('values from widgets and renderers', () => {
  it('invalid and restored signature', () => {
    const values = { day: '2027-01-02', at: '2027-01-01T10:30:00.123456Z', amount: 5 }
    const state = draftOf({
      type: 'object',
      properties: {
        day: { type: 'string', format: 'date' },
        at: { type: 'string', format: 'date-time' },
        amount: { type: 'number' }
      },
      required: ['day', 'at', 'amount']
    }, values)

    for (const [key, format] of [['day', 'date'], ['at', 'date-time']] as const) {
      const pointer = '/' + key
      const field = type(state, pointer)
      const initial = signature(field)
      field.widgetInvalid = true
      expect(signature(field)).not.toBe(initial)
      expect(isDirty(state)).toBe(true)
      const read = readDraft(state)
      expect(read.value).not.toHaveProperty(key)
      expect(read.problems).toEqual([{ pointer, fieldId: field.id, type: 'format', args: { format } }])

      expect(applyValue(state, field, values[key], EN)).toBe(true)
      expect(signature(field)).toBe(initial)
      expect(isDirty(state)).toBe(false)
      expect(readDraft(state)).toMatchObject({ value: values, problems: [], blocked: false })
    }

    const amount = type(state, '/amount')
    amount.widgetInvalid = true
    expect(readDraft(state).problems).toEqual([{ pointer: '/amount', fieldId: amount.id, type: 'notANumber' }])
  })

  it('accepts a value of the declared shape and refuses anything else', () => {
    const state = draftOf(shipment)
    expect(applyValue(state, type(state, '/count'), 3, EN)).toBe(true)
    expect(type(state, '/count').text).toBe('3')
    expect(applyValue(state, type(state, '/count'), '3', EN)).toBe(false)
    expect(applyValue(state, type(state, '/count'), 1.5, EN)).toBe(false)
    expect(applyValue(state, type(state, '/count'), Number.NaN, EN)).toBe(false)
    expect(applyValue(state, type(state, '/count'), 2 ** 60, EN)).toBe(false)
    expect(applyValue(state, type(state, '/count'), undefined, EN)).toBe(false)
    expect(applyValue(state, type(state, '/comment'), undefined, EN)).toBe(true)
    expect(type(state, '/comment').mode).toBe('absent')
    expect(applyValue(state, type(state, '/nickname'), null, EN)).toBe(true)
    expect(applyValue(state, type(state, '/count'), null, EN)).toBe(false)
  })
  it('refuses keys the schema does not declare', () => {
    const state = draftOf(shipment)
    const lines = type(state, '/lines')
    expect(applyValue(state, lines, [{ sku: 'a', qty: 1, evil: true }], EN)).toBe(false)
    expect(applyValue(state, lines, [{ sku: 'a', qty: 1 }], EN)).toBe(true)
    expect(readDraft(state).problems.map(p => p.pointer)).not.toContain('/lines/0/sku')
  })
  it('keeps the field identity when a value replaces its content', () => {
    const state = draftOf(shipment)
    const lines = type(state, '/lines')
    const id = lines.id
    applyValue(state, lines, [{ sku: 'a', qty: 1 }, { sku: 'b', qty: 2 }], EN)
    expect(lines.id).toBe(id)
    expect(lines.rows).toHaveLength(2)
  })
  it('shapeMatches rejects rows above the display limit and deep values', () => {
    const node = (compileSchema(shipment).root as ObjectNode).properties.find(p => p.key === 'lines')!.node
    expect(shapeMatches(node, Array.from({ length: LIMITS.arrayItems + 1 }, () => ({ sku: 'a', qty: 1 })))).toBe(false)
  })
  it('a widget marked invalid blocks the read until a valid value arrives', () => {
    const state = draftOf(shipment)
    type(state, '/outcome').text = '0'
    type(state, '/count').text = '1'
    const amount = type(state, '/amount')
    setMode(amount, 'value')
    amount.widgetInvalid = true
    expect(readDraft(state).problems.map(p => p.pointer)).toEqual(['/amount'])
    applyValue(state, amount, 5, EN)
    expect(readDraft(state).problems).toEqual([])
  })
})
