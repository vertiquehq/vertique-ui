import { expect, it } from 'vitest'
import { createUiContext, createEnglishLocale } from '../../main/ts/index.js'

const request = async (): Promise<never> => { throw Error('unexpected request') }

it('uses English with native formatting and no translator', async () => {
  const { locale } = createUiContext({ request, capabilities: [] })
  await locale.update({ languages: ['ar'] })
  expect(locale.direction).toBe('ltr')
  expect(locale.language).toBe('en')
  expect(locale.formatMessage({
    id: 'rows',
    defaultMessage: [{ type: 1, value: 'name' }, { type: 0, value: ': ' }, { type: 2, value: 'count' }]
  }, { name: 'Items', count: 1234 })).toBe('Items: 1,234')
  expect(locale.formatMessage({ id: 'name', defaultMessage: '{name} {count, number}' }, { name: '$&', count: 1234 })).toBe('$& 1,234')
  expect(locale.date('2025-01-03')).toBe('Jan 3, 2025')
  expect(locale.number(1000)).toBe('1,000')
  expect(locale.formatMessage({ id: 'unknown', defaultMessage: 'Hello {constructor}' })).toBe('Hello ')
})

it('accepts a host formatter without loading an engine', () => {
  const locale = { ...createEnglishLocale(), formatMessage: () => 'Shop' }
  const ctx = createUiContext({ request, capabilities: [], locale })
  expect(ctx.locale.formatMessage({ id: 'title', defaultMessage: 'Title' })).toBe('Shop')
})
