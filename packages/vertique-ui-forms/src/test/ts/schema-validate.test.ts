import { describe, expect, it } from 'vitest'
import { compileSchema, type SchemaNode } from '../../main/ts/schema-compile.js'
import { isDate, isDateTime, validateValue } from '../../main/ts/schema-validate.js'

function node(schema: unknown): SchemaNode {
  const compiled = compileSchema({ type: 'object', properties: { v: schema }, required: [] })
  const root = compiled.root
  if (root?.kind !== 'object') throw new Error('no root')
  return root.properties[0].node
}

const types = (schema: unknown, value: unknown) => validateValue(node(schema), value, '/v').map(p => p.type)

describe('validateValue: scalars', () => {
  it('checks string length in code points, not UTF-16 units', () => {
    const s = { type: 'string', minLength: 2, maxLength: 2 }
    expect(types(s, '😀😀')).toEqual([])
    expect(types(s, '😀')).toEqual(['minLength'])
    expect(types(s, 'abc')).toEqual(['maxLength'])
  })
  it('distinguishes empty, null and absent', () => {
    expect(types({ type: 'string', minLength: 1 }, '')).toEqual(['minLength'])
    expect(types({ type: 'string' }, '')).toEqual([])
    expect(types({ type: 'string' }, null)).toEqual(['type'])
    expect(types({ type: ['string', 'null'] }, null)).toEqual([])
    expect(types({ type: 'integer' }, 0)).toEqual([])
    expect(types({ type: 'boolean' }, false)).toEqual([])
  })
  it('reports inclusive and exclusive numeric bounds with exact arguments', () => {
    const s = { type: 'number', minimum: 1, exclusiveMaximum: 10 }
    expect(validateValue(node(s), 0, '/v')).toEqual([{ pointer: '/v', type: 'minimum', args: { value: 1, inclusive: true } }])
    expect(validateValue(node(s), 10, '/v')).toEqual([{ pointer: '/v', type: 'maximum', args: { value: 10, inclusive: false } }])
    expect(types(s, 1)).toEqual([])
    expect(types(s, 9.999)).toEqual([])
    expect(types({ type: 'number', exclusiveMinimum: 0 }, 0)).toEqual(['minimum'])
  })
  it('rejects wrong types, NaN, Infinity and unsafe integers', () => {
    expect(types({ type: 'integer' }, 1.5)).toEqual(['type'])
    expect(types({ type: 'integer' }, 2 ** 53)).toEqual(['type'])
    expect(types({ type: 'integer' }, '12')).toEqual(['type'])
    expect(types({ type: 'number' }, Number.NaN)).toEqual(['type'])
    expect(types({ type: 'number' }, Number.POSITIVE_INFINITY)).toEqual(['type'])
    expect(types({ type: 'string' }, 5)).toEqual(['type'])
    expect(types({ type: 'boolean' }, 'true')).toEqual(['type'])
  })
  it('checks enumerations', () => {
    expect(types({ type: 'string', enum: ['A', 'B'] }, 'C')).toEqual(['enum'])
    expect(types({ type: 'string', enum: ['A', 'B'] }, 'A')).toEqual([])
    expect(types({ type: 'integer', enum: [1, 2] }, 3)).toEqual(['enum'])
  })
  it('leaves patterns to the server, even hostile ones, without running them', () => {
    const start = Date.now()
    expect(types({ type: 'string', pattern: '^(a+)+$' }, `${'a'.repeat(5000)}!`)).toEqual([])
    expect(types({ type: 'string', pattern: '^[A-Z]+$' }, 'abc')).toEqual([])
    expect(Date.now() - start).toBeLessThan(100)
  })
})

describe('validateValue: formats', () => {
  it('validates dates as real calendar dates', () => {
    expect(isDate('2026-02-28')).toBe(true)
    expect(isDate('2026-02-29')).toBe(false)
    expect(isDate('2028-02-29')).toBe(true)
    expect(isDate('2026-13-01')).toBe(false)
    expect(isDate('2026-1-1')).toBe(false)
    expect(isDate('20260101')).toBe(false)
  })
  it('requires a zone for date-time so the wire value is never ambiguous', () => {
    expect(isDateTime('2026-12-31T09:30:00Z')).toBe(true)
    expect(isDateTime('2026-12-31T09:30:00+02:00')).toBe(true)
    expect(isDateTime('2026-12-31T09:30:00.123456Z')).toBe(true)
    expect(isDateTime('2026-12-31T09:30:00')).toBe(false)
    expect(isDateTime('2026-12-31 09:30:00Z')).toBe(false)
    expect(isDateTime('2026-12-31T24:00:00Z')).toBe(false)
    expect(isDateTime('2026-12-31T09:60:00Z')).toBe(false)
    expect(isDateTime('2026-12-31T09:30:00+25:00')).toBe(false)
    expect(isDateTime('2026-02-30T09:30:00Z')).toBe(false)
  })
  it('applies formats through the schema', () => {
    expect(types({ type: 'string', format: 'date' }, '2026-02-30')).toEqual(['format'])
    expect(types({ type: 'string', format: 'date-time' }, '2026-02-03T00:00:00')).toEqual(['format'])
    expect(types({ type: 'string', format: 'decimal' }, '1.5')).toEqual([])
    expect(types({ type: 'string', format: 'decimal' }, '1,5')).toEqual(['format'])
    expect(types({ type: 'string', format: 'decimal' }, '.5')).toEqual(['format'])
    expect(types({ type: 'string', format: 'unknown-format' }, 'anything')).toEqual([])
  })
})

describe('validateValue: structure', () => {
  const schema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      note: { type: ['string', 'null'] },
      tags: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1, maxItems: 3, uniqueItems: true },
      lines: { type: 'array', items: { type: 'object', properties: { sku: { type: 'string' }, qty: { type: 'integer', minimum: 1 } }, required: ['sku'] } }
    },
    required: ['name']
  }
  const root = compileSchema(schema).root as SchemaNode

  it('requires only declared required members and maps pointers with escaping', () => {
    expect(validateValue(root, {})).toEqual([{ pointer: '/name', type: 'required' }])
    expect(validateValue(root, { name: 'x' })).toEqual([])
    expect(validateValue(root, { name: 'x', note: null })).toEqual([])
  })
  it('treats a present undefined member as absent', () => {
    expect(validateValue(root, { name: undefined }).map(p => p.type)).toEqual(['required'])
  })
  it('checks array bounds, items, uniqueness and nested required with indexes', () => {
    expect(validateValue(root, { name: 'x', tags: [] }).map(p => `${p.pointer}:${p.type}`)).toEqual(['/tags:minItems'])
    expect(validateValue(root, { name: 'x', tags: ['a', 'a'] }).map(p => `${p.pointer}:${p.type}`)).toEqual(['/tags:uniqueItems'])
    expect(validateValue(root, { name: 'x', tags: ['a', 'b', 'c', 'd'] }).map(p => `${p.pointer}:${p.type}`)).toEqual(['/tags:maxItems'])
    expect(validateValue(root, { name: 'x', tags: ['a', ''] }).map(p => `${p.pointer}:${p.type}`)).toEqual(['/tags/1:minLength'])
    expect(validateValue(root, { name: 'x', lines: [{ sku: 'a', qty: 1 }, { qty: 0 }] }).map(p => `${p.pointer}:${p.type}`)).toEqual([
      '/lines/1/sku:required',
      '/lines/1/qty:minimum'
    ])
  })
  it('rejects a non-object where an object is expected, including arrays and null prototypes of classes', () => {
    expect(validateValue(root, []).map(p => p.type)).toEqual(['type'])
    expect(validateValue(root, null).map(p => p.type)).toEqual(['type'])
    expect(validateValue(root, new Map()).map(p => p.type)).toEqual(['type'])
  })
  it('reports unsupported nodes instead of passing them', () => {
    const unsupported = compileSchema({ type: 'object', properties: { a: { type: 'object' } } }).root as SchemaNode
    expect(validateValue(unsupported, { a: {} }).map(p => p.type)).toEqual(['unsupported'])
  })
})

describe('intersecting null constraints', () => {
  it('requires both the declared type and the enum to allow null', () => {
    expect(types({ type: ['string', 'null'], enum: ['a'] }, null)).toEqual(['type'])
    expect(types({ type: 'string', enum: ['a', null] }, null)).toEqual(['type'])
    expect(types({ type: ['string', 'null'], enum: ['a', null] }, null)).toEqual([])
    expect(types({ allOf: [{ enum: ['a', null] }, { enum: ['a'] }] }, null)).toEqual(['type'])
  })

  it('keeps the null arm independent of constraints on the other arm', () => {
    const anyOf = [{ type: 'string', enum: ['a'] }, { type: 'null' }]
    expect(types({ anyOf }, null)).toEqual([])
    expect(types({ anyOf, enum: ['a'] }, null)).toEqual(['type'])
  })
})
