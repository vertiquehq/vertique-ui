import { describe, expect, it } from 'vitest'
import { createFieldRegistry } from '../../main/ts/form-types.js'

const widget = { types: ['number'] as const, mount: () => ({ update() {}, dispose() {} }) }

describe('registries', () => {
  it('rejects duplicate and malformed widget names and unregisters', () => {
    const registry = createFieldRegistry()
    const off = registry.register('money', widget)
    expect(registry.get('money')).toBe(widget)
    expect(() => registry.register('money', widget)).toThrow()
    for (const bad of ['', '1x', 'a b', '<script>', 'x'.repeat(65)]) expect(() => registry.register(bad, widget), bad).toThrow()
    off()
    expect(registry.get('money')).toBeUndefined()
    registry.register('money', widget)
  })
  it('does not unregister a later registration with a stale remover', () => {
    const registry = createFieldRegistry()
    const off = registry.register('a', widget)
    off()
    const other = { ...widget }
    registry.register('a', other)
    off()
    expect(registry.get('a')).toBe(other)
  })
})
