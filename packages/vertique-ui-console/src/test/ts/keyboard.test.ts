import { describe, expect, it } from 'vitest'
import { isEditableTarget, isSearchShortcut, shortcutLabel, type KeyLike } from '../../main/ts/keyboard.js'

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...extra })

describe('isSearchShortcut', () => {
  it('accepts Ctrl+K and Cmd+K', () => {
    expect(isSearchShortcut(key('k', { ctrlKey: true }), false)).toBe(true)
    expect(isSearchShortcut(key('K', { metaKey: true }), true)).toBe(true)
  })

  it('accepts / only outside text entry', () => {
    expect(isSearchShortcut(key('/'), false)).toBe(true)
    expect(isSearchShortcut(key('/'), true)).toBe(false)
  })

  it('rejects other chords, composition and handled events', () => {
    expect(isSearchShortcut(key('k'), false)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true, shiftKey: true }), false)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true, altKey: true }), false)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true, metaKey: true }), false)).toBe(false)
    expect(isSearchShortcut(key('/', { ctrlKey: true }), false)).toBe(false)
    expect(isSearchShortcut(key('/', { isComposing: true }), false)).toBe(false)
    expect(isSearchShortcut(key('k', { ctrlKey: true, defaultPrevented: true }), false)).toBe(false)
  })
})

describe('isEditableTarget', () => {
  const el = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, getAttribute: () => null, ...extra })

  it('recognises text entry', () => {
    for (const tag of ['INPUT', 'textarea', 'Select']) expect(isEditableTarget(el(tag))).toBe(true)
    expect(isEditableTarget(el('DIV', { isContentEditable: true }))).toBe(true)
    expect(isEditableTarget(el('DIV', { getAttribute: (n: string) => (n === 'role' ? 'combobox' : null) }))).toBe(true)
  })

  it('does not treat ordinary elements or junk as editable', () => {
    expect(isEditableTarget(el('BUTTON'))).toBe(false)
    expect(isEditableTarget(null)).toBe(false)
    expect(isEditableTarget('input')).toBe(false)
    expect(isEditableTarget({})).toBe(false)
  })
})

describe('shortcutLabel', () => {
  it('matches the platform', () => {
    expect(shortcutLabel('MacIntel')).toBe('⌘K')
    expect(shortcutLabel('iPhone')).toBe('⌘K')
    expect(shortcutLabel('Win32')).toBe('Ctrl K')
    expect(shortcutLabel(undefined)).toBe('Ctrl K')
  })
})
