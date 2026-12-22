import { describe, expect, it } from 'vitest'
import { createLocaleContext } from '@vertique/ui-core'
import { stretch } from './locale.js'

describe('the pseudo language', () => {
  const locale = createLocaleContext({ languages: ['en'] })

  it('lengthens a text source and keeps its placeholders', () => {
    const text = stretch({ id: 'demo.t', defaultMessage: 'Save {name}' }, true)
    expect(locale.formatMessage(text, { name: 'x' })).toMatch(/^\[S.v. x.*\]$/)
  })

  it('lengthens a precompiled source, including plural branches, and keeps placeholders', () => {
    const precompiled = [
      { type: 6, value: 'count', offset: 0, pluralType: 'cardinal', options: {
        one: { value: [{ type: 7 }, { type: 0, value: ' task' }] },
        other: { value: [{ type: 7 }, { type: 0, value: ' tasks' }] }
      } }
    ]
    const out = locale.formatMessage(stretch({ id: 'demo.p', defaultMessage: precompiled }, true), { count: 2 })
    expect(out).toContain('2')
    expect(out).toMatch(/\[.*·.*\]/)
    expect(out).not.toBe('2 tasks')
  })

  it('leaves a message alone unless the language is pseudo', () => {
    const descriptor = { id: 'demo.t', defaultMessage: 'Save' }
    expect(stretch(descriptor, false)).toBe(descriptor)
  })
})
