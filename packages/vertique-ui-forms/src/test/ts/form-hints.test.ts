import { describe, expect, it } from 'vitest'
import { createLocaleContext } from '@vertique/ui-core'
import { humanize, localizedText, lookupHint, readHints } from '../../main/ts/form-hints.js'
import { describeProblem, describeReason, type MessageEnv } from '../../main/ts/form-messages.js'
import { arrangeProperties, createEnv, dependencyValues, enumLabel, fieldLabel, pickWidget, type FormSource } from '../../main/ts/form-model.js'
import type { FieldRegistry } from '../../main/ts/form-types.js'
import { compileSchema, type ObjectNode } from '../../main/ts/schema-compile.js'

const env: MessageEnv = {
  formatMessage: createLocaleContext({ languages: ['en'] }).formatMessage,
  format: value => `#${value}`
}

describe('readHints', () => {
  it('keeps only known members, scalars and bounded text', () => {
    const hints = readHints({
      '/amount': { label: 'Total', widget: 'money', currencyPath: '/currency', order: 2, group: 'Money', evil: { nested: 1 }, 'bad key!': 'x', onclick: 'alert(1)' },
      '/other': 'not an object',
      'no-slash': { label: 'x' }
    })
    expect([...hints.keys()]).toEqual(['/amount'])
    const hint = hints.get('/amount')!
    expect(hint).toMatchObject({ label: 'Total', widget: 'money', order: 2, group: 'Money' })
    expect(hint.members).toEqual({ label: 'Total', widget: 'money', currencyPath: '/currency', order: 2, group: 'Money', onclick: 'alert(1)' })
    expect(Object.keys(hint.members)).not.toContain('evil')
  })
  it('rejects widget names that are not plain identifiers', () => {
    expect(readHints({ '/a': { widget: '<img src=x onerror=1>' } }).get('/a')?.widget).toBeUndefined()
    expect(readHints({ '/a': { widget: 'x'.repeat(65) } }).get('/a')?.widget).toBeUndefined()
  })
  it('bounds the number of hints and the text length', () => {
    const many = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [`/f${i}`, { label: 'x' }]))
    expect(readHints(many).size).toBe(1000)
    const long = readHints({ '/a': { label: 'x'.repeat(5000) } }).get('/a')!
    expect((long.label as string).length).toBe(200)
  })
  it('ignores non-object input and non-finite order', () => {
    expect(readHints(null).size).toBe(0)
    expect(readHints([]).size).toBe(0)
    expect(readHints({ '/a': { order: Number.POSITIVE_INFINITY } }).get('/a')?.order).toBeUndefined()
  })
  it('finds a hint by exact pointer, then by wildcard for rows', () => {
    const hints = readHints({ '/lines/*/qty': { label: 'Quantity' }, '/lines/1/qty': { label: 'Second' } })
    expect(lookupHint(hints, '/lines/0/qty')?.label).toBe('Quantity')
    expect(lookupHint(hints, '/lines/1/qty')?.label).toBe('Second')
    expect(lookupHint(hints, '/lines/0/sku')).toBeUndefined()
  })
  it('reads localized labels and picks by language', () => {
    const hint = readHints({ '/a': { label: { fi: 'Summa', en: 'Amount', 'bad tag': 'x' } } }).get('/a')!
    expect(localizedText(hint.label, 'fi-FI')).toBe('Summa')
    expect(localizedText(hint.label, 'de')).toBe('Amount')
    expect(localizedText({ fi: 'Summa' }, 'de')).toBe('Summa')
    expect(localizedText('plain', 'fi')).toBe('plain')
    expect(localizedText(undefined, 'fi')).toBeUndefined()
  })
})

describe('humanize', () => {
  it('makes plain readable labels', () => {
    expect(humanize('amountEur')).toBe('Amount eur')
    expect(humanize('first_name')).toBe('First name')
    expect(humanize('x')).toBe('X')
    expect(humanize('')).toBe('')
  })
})

describe('describeProblem', () => {
  const d = (type: string | undefined, args?: Record<string, unknown>) => describeProblem(env, { ...(type ? { type } : {}), ...(args ? { args } : {}) })
  it('uses exact, checked arguments for bounds', () => {
    expect(d('minimum', { value: 18, inclusive: true })).toBe('Enter #18 or more.')
    expect(d('minimum', { value: 18, inclusive: false })).toBe('Enter a value greater than #18.')
    expect(d('maximum', { value: 5, inclusive: true })).toBe('Enter #5 or less.')
    expect(d('maximum', { value: '9223372036854775807', inclusive: false })).toBe('Enter a value less than 9223372036854775807.')
  })
  it('falls back to general guidance and never guesses a side', () => {
    expect(d('minimum', { value: 18 })).toBe('This value is outside the allowed range.')
    expect(d('maximum', { inclusive: true })).toBe('This value is outside the allowed range.')
    expect(d('minimum', { value: '<b>x</b>', inclusive: true })).toBe('This value is outside the allowed range.')
    expect(d('minLength', { value: -1 })).toBe('The text length is not allowed.')
    expect(d('minItems', { value: 'x' })).toBe('The number of items is not allowed.')
  })
  it('keeps characters and items distinct', () => {
    expect(d('maxLength', { value: 8 })).toBe('Use at most 8 characters.')
    expect(d('maxItems', { value: 3 })).toBe('Use at most 3 items.')
  })
  it('never shows a pattern, server text or an unknown format', () => {
    expect(d('pattern', { regexp: '^(a+)+$' })).not.toContain('(a+)')
    expect(d('format', { format: '<script>' })).toBe('The value is not in the expected format.')
    expect(d('format', { format: 'email' })).toBe('Enter a valid email address.')
    expect(d('type', { expected: '<img>' })).toBe('This value is not valid.')
    expect(d('something-new', { detail: 'internal exception at Foo.java' })).toBe('This value is not valid.')
    expect(d(undefined)).toBe('This value is not valid.')
  })
  it('covers every client-side problem type', () => {
    for (const type of ['required', 'minLength', 'maxLength', 'minItems', 'maxItems', 'uniqueItems', 'pattern', 'enum', 'notANumber', 'ambiguousNumber', 'notInteger', 'unsafeNumber', 'unsupported']) {
      expect(d(type, { value: 1 }).length, type).toBeGreaterThan(5)
      expect(d(type, { value: 1 }), type).not.toBe('This value is not valid.')
    }
  })
  it('has a message for every unsupported reason', () => {
    for (const reason of ['tooLarge', 'dialect', 'root', 'remoteRef', 'unresolvedRef', 'cycle', 'refHops', 'union', 'keyword', 'type', 'freeform', 'depth', 'conflict', 'numeric', 'falseSchema', 'pattern', 'enum', 'limit'] as const) {
      expect(describeReason(env.formatMessage, reason).length, reason).toBeGreaterThan(10)
    }
  })
})

describe('labels, ordering and widgets', () => {
  const schema = compileSchema({
    type: 'object',
    properties: {
      applicant: { type: 'string', title: 'Applicant name' },
      amount: { type: 'number' },
      currency: { type: 'string', enum: ['EUR', 'USD'] },
      notes: { type: 'string' }
    }
  }).root as ObjectNode
  const formatMessage: MessageEnv['formatMessage'] = env.formatMessage
  const hints = {
    '/applicant': { label: 'Requested by', order: 2 },
    '/amount': { label: { fi: 'Summa', en: 'Total' }, widget: 'money', currencyPath: '/currency', order: 1, group: 'Money' },
    '/currency': { group: 'Money' }
  }
  const make = (source: FormSource = {}) => createEnv(formatMessage, undefined, { hints, ...source })

  it('prefers hint, then schema title, then a humanized key', () => {
    const e = make()
    const node = (key: string) => schema.properties.find(p => p.key === key)!.node
    expect(fieldLabel(e, '/applicant', 'applicant', node('applicant'))).toBe('Requested by')
    expect(fieldLabel(e, '/amount', 'amount', node('amount'))).toBe('Total')
    expect(fieldLabel(e, '/notes', 'notes', node('notes'))).toBe('Notes')
    expect(fieldLabel({ ...e, hints: new Map() }, '/applicant', 'applicant', node('applicant'))).toBe('Applicant name')
    expect(fieldLabel(e, '/lines/0', undefined, node('notes'), 3)).toBe('Item 3')
  })
  it('lets the host business label win', () => {
    const e = createEnv(formatMessage, { locale: { language: 'fi', number: (v: number) => String(v) } } as never, { hints, labels: q => (q.pointer === '/notes' ? 'Huomiot' : undefined) })
    expect(fieldLabel(e, '/notes', 'notes', schema.properties[3].node)).toBe('Huomiot')
    expect(fieldLabel(e, '/applicant', 'applicant', schema.properties[0].node)).toBe('Requested by')
  })
  it('survives a throwing or oversized host label', () => {
    const throwing = createEnv(formatMessage, { locale: { language: 'en', number: String } } as never, { hints, labels: () => { throw new Error('x') } })
    expect(fieldLabel(throwing, '/notes', 'notes', schema.properties[3].node)).toBe('Notes')
    const long = createEnv(formatMessage, { locale: { language: 'en', number: String } } as never, { hints, labels: () => 'x'.repeat(1000) })
    expect(fieldLabel(long, '/notes', 'notes', schema.properties[3].node).length).toBe(200)
  })
  it('orders by hint order, keeps others after, and groups with ungrouped first', () => {
    const blocks = arrangeProperties(make(), schema.properties, p => `/${p.key}`)
    expect(blocks.map(b => [b.group, b.entries.map(e => e.item.key)])).toEqual([
      [undefined, ['applicant', 'notes']],
      ['Money', ['amount', 'currency']]
    ].map(([g, k]) => [g, k]))
  })
  it('never creates a field for a hint on an unknown path', () => {
    const e = createEnv(formatMessage, undefined, { hints: { '/ghost': { label: 'Ghost' } } })
    const blocks = arrangeProperties(e, schema.properties, p => `/${p.key}`)
    expect(blocks.flatMap(b => b.entries.map(x => x.item.key))).not.toContain('ghost')
  })
  it('picks a registered widget only when compatible with the field type', () => {
    const registered = { types: ['number'] as const, mount: () => ({ update() {}, dispose() {} }) }
    const fields = fieldRegistryLike({ money: registered })
    const e = make({ fields })
    expect(pickWidget(e, '/amount', schema.properties[1].node)?.name).toBe('money')
    const wrongType = createEnv(formatMessage, undefined, { hints: { '/applicant': { widget: 'money' } }, fields })
    expect(pickWidget(wrongType, '/applicant', schema.properties[0].node)).toBeUndefined()
    expect(pickWidget(make(), '/amount', schema.properties[1].node)).toBeUndefined()
  })
  it('gives widgets only the dependencies a hint names, without reading outside the document', () => {
    const hint = readHints({ '/a': { currencyPath: '/currency', label: 'x', otherPath: '/missing', badPath: 5 } }).get('/a')
    expect(dependencyValues(hint, p => (p === '/currency' ? 'EUR' : undefined))).toEqual({ currencyPath: 'EUR' })
    expect(dependencyValues(undefined, () => 1)).toEqual({})
  })
  it('labels enumeration values without inventing a meaning', () => {
    const e = make()
    expect(enumLabel(e, '/currency', 'EUR')).toBe('EUR')
    expect(enumLabel(e, '/flag', true)).toBe('Yes')
    expect(enumLabel(e, '/count', 3)).toBe('3')
  })
})

function fieldRegistryLike(widgets: Record<string, unknown>): FieldRegistry {
  return { get: (name: string) => widgets[name], register: () => () => {} } as never
}
