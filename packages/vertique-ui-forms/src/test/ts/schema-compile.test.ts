import { describe, expect, it } from 'vitest'
import { compileSchema, type ObjectNode, type SchemaNode } from '../../main/ts/schema-compile.js'
import { LIMITS } from '../../main/ts/schema-values.js'

const D = 'https://json-schema.org/draft/2020-12/schema'

function root(schema: unknown): ObjectNode {
  const compiled = compileSchema(schema)
  expect(compiled.root?.kind).toBe('object')
  return compiled.root as ObjectNode
}

function prop(node: ObjectNode, key: string): SchemaNode {
  const found = node.properties.find(p => p.key === key)
  expect(found, `property ${key}`).toBeDefined()
  return (found as { node: SchemaNode }).node
}

describe('compileSchema with schemas shaped like the Vertique generator output', () => {
  it('compiles an ordinary pojo with required and length bounds', () => {
    const compiled = compileSchema({
      $schema: D,
      properties: { code: { maxLength: 8, minLength: 2, type: 'string' }, name: { type: 'string' } },
      required: ['name'],
      type: 'object'
    })
    expect(compiled.writable).toBe(true)
    const node = compiled.root as ObjectNode
    expect(node.properties.map(p => [p.key, p.required])).toEqual([
      ['code', false],
      ['name', true]
    ])
    expect(prop(node, 'code')).toMatchObject({ kind: 'string', minLength: 2, maxLength: 8 })
  })

  it('reads nullable type arrays and the anyOf null wrapper', () => {
    const node = root({
      type: 'object',
      properties: {
        nickname: { type: ['string', 'null'] },
        parent: { anyOf: [{ type: 'null' }, { type: 'integer', minimum: 1 }] },
        other: { oneOf: [{ type: 'number' }, { type: 'null', title: 'none' }] }
      }
    })
    expect(prop(node, 'nickname')).toMatchObject({ kind: 'string', nullable: true })
    expect(prop(node, 'parent')).toMatchObject({ kind: 'integer', nullable: true, minimum: 1 })
    expect(prop(node, 'other')).toMatchObject({ kind: 'number', nullable: true })
  })

  it('keeps enums, constraints, formats and the decimal string profile', () => {
    const node = root({
      type: 'object',
      properties: {
        color: { enum: ['RED', 'GREEN'], type: 'string' },
        bornOn: { format: 'date', type: 'string' },
        amount: { format: 'decimal', maxLength: 100, pattern: '^-?[0-9]+(\\.[0-9]+)?$', type: 'string' },
        quantity: { maximum: 100, minimum: 1, type: 'integer' }
      }
    })
    expect(prop(node, 'color')).toMatchObject({ kind: 'string', enumValues: ['RED', 'GREEN'] })
    expect(prop(node, 'bornOn')).toMatchObject({ format: 'date' })
    expect(prop(node, 'amount')).toMatchObject({ format: 'decimal', patterns: ['^-?[0-9]+(\\.[0-9]+)?$'] })
    expect(prop(node, 'quantity')).toMatchObject({ minimum: 1, maximum: 100 })
  })

  it('merges allOf constraint refinements of the same string', () => {
    const node = root({
      type: 'object',
      properties: {
        amount: {
          allOf: [
            { format: 'decimal', maxLength: 100, pattern: '^-?[0-9]+(\\.[0-9]+)?$', type: 'string' },
            { maxLength: 20, pattern: '^-?[0-9]+\\.[0-9]{2}$' }
          ]
        }
      }
    })
    const amount = prop(node, 'amount')
    expect(amount).toMatchObject({ kind: 'string', maxLength: 20 })
    expect((amount as unknown as { patterns: string[] }).patterns).toHaveLength(2)
  })

  it('resolves local $defs references, including siblings and nested arrays', () => {
    const compiled = compileSchema({
      type: 'object',
      $defs: { line: { type: 'object', properties: { sku: { type: 'string' }, qty: { type: 'integer', minimum: 1 } }, required: ['sku'] } },
      properties: { lines: { type: 'array', items: { $ref: '#/$defs/line' }, maxItems: 5, minItems: 1 } },
      required: ['lines']
    })
    expect(compiled.writable).toBe(true)
    const lines = prop(compiled.root as ObjectNode, 'lines')
    expect(lines).toMatchObject({ kind: 'array', minItems: 1, maxItems: 5 })
    const item = (lines as { item: ObjectNode }).item
    expect(item.properties.map(p => p.key)).toEqual(['sku', 'qty'])
  })

  it('treats a pointer with escaped segments as the same definition', () => {
    const compiled = compileSchema({
      type: 'object',
      $defs: { 'a/b': { type: 'string' }, 'c~d': { type: 'boolean' } },
      properties: { x: { $ref: '#/$defs/a~1b' }, y: { $ref: '#/$defs/c~0d' } }
    })
    expect(compiled.writable).toBe(true)
  })
})

describe('compileSchema refuses what generic writes cannot do safely', () => {
  const reasons = (schema: unknown) => compileSchema(schema).problems.map(p => `${p.reason}@${p.pointer}`)

  it('rejects remote references and never resolves them', () => {
    const compiled = compileSchema({ type: 'object', properties: { a: { $ref: 'https://evil.example/s.json' } } })
    expect(compiled.writable).toBe(false)
    expect(reasons({ type: 'object', properties: { a: { $ref: 'other.json#/x' } } })).toEqual(['remoteRef@/a'])
  })

  it('rejects anchors, dynamic references and ids', () => {
    for (const keyword of ['$anchor', '$dynamicRef', '$dynamicAnchor', '$id']) {
      expect(compileSchema({ type: 'object', properties: { a: { type: 'string', [keyword]: 'x' } } }).writable, keyword).toBe(false)
    }
  })

  it('rejects an unresolvable local reference', () => {
    expect(reasons({ type: 'object', properties: { a: { $ref: '#/$defs/missing' } } })).toEqual(['unresolvedRef@/a'])
  })

  it('rejects a cycle through the root and through definitions', () => {
    expect(reasons({ type: 'object', properties: { parent: { $ref: '#' }, value: { type: 'string' } } })).toEqual(['cycle@/parent'])
    const loop = compileSchema({
      type: 'object',
      $defs: { a: { type: 'object', properties: { b: { $ref: '#/$defs/b' } } }, b: { type: 'object', properties: { a: { $ref: '#/$defs/a' } } } },
      properties: { start: { $ref: '#/$defs/a' } }
    })
    expect(loop.writable).toBe(false)
    expect(loop.problems.some(p => p.reason === 'cycle')).toBe(true)
  })

  it('stops a reference chain that is too long', () => {
    const defs: Record<string, unknown> = {}
    for (let i = 0; i < 40; i++) defs[`d${i}`] = { $ref: `#/$defs/d${i + 1}` }
    defs.d40 = { type: 'string' }
    const compiled = compileSchema({ type: 'object', $defs: defs, properties: { x: { $ref: '#/$defs/d0' } } })
    expect(compiled.writable).toBe(false)
    expect(compiled.problems[0].reason).toBe('refHops')
  })

  it('rejects overlapping oneOf null branches without changing anyOf semantics', () => {
    const choices = [{ type: 'null' }, { type: ['string', 'null'], enum: ['low', null] }]
    expect(reasons({ type: 'object', properties: { a: { oneOf: choices } } })).toEqual(['union@/a'])
    expect(reasons({ type: 'object', properties: { a: { anyOf: choices } } })).toEqual([])
  })

  it('rejects ambiguous unions, polymorphism and unsupported keywords', () => {
    expect(reasons({ type: 'object', properties: { a: { anyOf: [{ type: 'string' }, { type: 'integer' }] } } })).toEqual(['union@/a'])
    expect(reasons({ anyOf: [{ type: 'object', properties: { kind: { const: 'car' } } }, { type: 'object', properties: { kind: { const: 'truck' } } }] })).toEqual(['union@'])
    expect(reasons({ type: 'object', properties: { a: { type: ['string', 'integer'] } } })).toEqual(['union@/a'])
    for (const keyword of ['not', 'if', 'multipleOf', 'prefixItems', 'patternProperties', 'dependentRequired', 'unevaluatedProperties', 'minProperties', 'contains']) {
      expect(compileSchema({ type: 'object', properties: { a: { type: 'string', [keyword]: 1 } } }).writable, keyword).toBe(false)
    }
    expect(compileSchema({ type: 'object', properties: { a: { type: 'string', unknownKeyword: true } } }).writable).toBe(false)
  })

  it('accepts private x- extension annotations but not unknown keywords', () => {
    expect(compileSchema({ type: 'object', properties: { a: { type: 'string', 'x-vertique-nullable': true } } }).writable).toBe(true)
  })

  it('rejects map-like objects, tuple arrays and untyped schemas', () => {
    expect(reasons({ type: 'object', properties: { counts: { type: 'object' } } })).toEqual(['freeform@/counts'])
    expect(reasons({ type: 'object', properties: { m: { type: 'object', properties: {}, additionalProperties: { type: 'string' } } } })).toEqual(['freeform@/m'])
    expect(reasons({ type: 'object', properties: { t: { type: 'array', items: [{ type: 'string' }] } } })).toEqual(['keyword@/t'])
    expect(reasons({ type: 'object', properties: { u: {} } })).toEqual(['type@/u'])
    expect(reasons({ type: 'object', properties: { u: { type: 'array' } } })).toEqual(['type@/u'])
  })

  it('rejects a false schema, non-finite bounds and exclusive booleans', () => {
    expect(reasons({ type: 'object', properties: { a: false } })).toEqual(['falseSchema@/a'])
    expect(reasons({ type: 'object', properties: { a: { type: 'integer', minimum: '9223372036854775807' } } })).toEqual(['numeric@/a'])
    expect(reasons({ type: 'object', properties: { a: { type: 'number', exclusiveMinimum: true } } })).toEqual(['numeric@/a'])
  })

  it('records patterns for the server and never evaluates them in the browser', () => {
    const real = globalThis.RegExp
    let constructed = 0
    globalThis.RegExp = new Proxy(real, { construct(target, args, newTarget) { constructed++; return Reflect.construct(target, args, newTarget) } }) as RegExpConstructor
    try {
      for (const pattern of ['^(a+)+$', '(a|aa)+$', '(?=x)y', '(a)\\1', '[']) {
        const compiled = compileSchema({ type: 'object', properties: { s: { type: 'string', pattern } } })
        expect(compiled.problems, pattern).toEqual([])
        expect(compiled.writable, pattern).toBe(true)
      }
    } finally {
      globalThis.RegExp = real
    }
    expect(constructed).toBe(0)
  })

  it('rejects a pattern that is not text, empty or overlong', () => {
    for (const pattern of [5, '', 'a'.repeat(257), {}, null]) {
      expect(compileSchema({ type: 'object', properties: { s: { type: 'string', pattern } } }).problems.map(p => p.reason), String(pattern)).toEqual(['pattern'])
    }
  })

  it('rejects unsatisfiable constraint pairs instead of rendering an impossible field', () => {
    expect(reasons({ type: 'object', properties: { s: { type: 'string', minLength: 5, maxLength: 2 } } })).toEqual(['conflict@/s'])
    expect(reasons({ type: 'object', properties: { n: { type: 'number', minimum: 5, maximum: 2 } } })).toEqual(['conflict@/n'])
    expect(reasons({ type: 'object', properties: { n: { type: 'number', exclusiveMinimum: 5, maximum: 5 } } })).toEqual(['conflict@/n'])
    expect(reasons({ type: 'object', properties: { s: { type: 'string', enum: [1, 2] } } })).toEqual(['enum@/s'])
  })

  it('rejects a required name that has no declared property', () => {
    expect(compileSchema({ type: 'object', properties: { a: { type: 'string' } }, required: ['ghost'] }).writable).toBe(false)
  })

  it('rejects the prototype key as a property name', () => {
    const schema = JSON.parse('{"type":"object","properties":{"__proto__":{"type":"string"}}}')
    expect(compileSchema(schema).writable).toBe(false)
  })

  it('rejects an unknown dialect and a non-object root', () => {
    expect(compileSchema({ $schema: 'https://example.com/custom', type: 'object', properties: {} }).problems[0].reason).toBe('dialect')
    const scalar = compileSchema({ type: 'string' })
    expect(scalar.writable).toBe(false)
    expect(scalar.problems[0].reason).toBe('root')
    for (const bad of [null, 5, 'x', [], true]) expect(compileSchema(bad).writable).toBe(false)
  })

  it('accepts older dialect identifiers', () => {
    expect(compileSchema({ $schema: 'http://json-schema.org/draft-07/schema#', type: 'object', properties: { a: { type: 'string' } } }).writable).toBe(true)
  })
})

describe('compileSchema limits', () => {
  it('refuses a schema above the size limit and one just below', () => {
    const big = (n: number) => ({ type: 'object', properties: { a: { type: 'string', description: 'x'.repeat(n) } } })
    expect(compileSchema(big(LIMITS.schemaBytes + 10)).problems[0]?.reason).toBe('tooLarge')
    const ok = compileSchema({ type: 'object', properties: { a: { type: 'string', $comment: 'x'.repeat(LIMITS.schemaBytes - 200) } } })
    expect(ok.problems).toEqual([])
    expect(ok.writable).toBe(true)
  })

  it('accepts 12 nested object levels and refuses the 13th', () => {
    const nest = (levels: number): unknown => {
      let node: unknown = { type: 'string' }
      for (let i = 0; i < levels; i++) node = { type: 'object', properties: { n: node } }
      return node
    }
    // root counts as depth 0, the innermost string sits at depth `levels`
    expect(compileSchema(nest(LIMITS.depth)).writable).toBe(true)
    const over = compileSchema(nest(LIMITS.depth + 1))
    expect(over.writable).toBe(false)
    expect(over.truncated).toBe(true)
    expect(over.problems.some(p => p.reason === 'depth')).toBe(true)
  })

  it('caps generated fields at 500 and reports truncation', () => {
    const properties = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`f${i}`, { type: 'string' }]))
    const exact = compileSchema({ type: 'object', properties: properties(LIMITS.fields) })
    expect(exact.truncated).toBe(false)
    expect(exact.writable).toBe(true)
    expect(exact.fieldCount).toBe(LIMITS.fields)
    const over = compileSchema({ type: 'object', properties: properties(LIMITS.fields + 1) })
    expect(over.truncated).toBe(true)
    expect(over.writable).toBe(false)
    expect((over.root as ObjectNode).properties).toHaveLength(LIMITS.fields)
  })

  it('stops exponential reference expansion with the field budget', () => {
    const defs: Record<string, unknown> = { leaf: { type: 'string' } }
    for (let i = 0; i < 10; i++) {
      const next = i === 0 ? 'leaf' : `l${i - 1}`
      defs[`l${i}`] = { type: 'object', properties: { a: { $ref: `#/$defs/${next}` }, b: { $ref: `#/$defs/${next}` } } }
    }
    const compiled = compileSchema({ type: 'object', $defs: defs, properties: { x: { $ref: '#/$defs/l9' } } })
    expect(compiled.truncated).toBe(true)
    expect(compiled.writable).toBe(false)
    expect(compiled.fieldCount).toBeLessThanOrEqual(LIMITS.fields)
  })

  it('does not blow the stack on a huge flat allOf', () => {
    const compiled = compileSchema({ type: 'object', properties: { a: { allOf: Array.from({ length: 1000 }, () => ({ type: 'string' })) } } })
    expect(compiled.writable).toBe(false)
  })
})
