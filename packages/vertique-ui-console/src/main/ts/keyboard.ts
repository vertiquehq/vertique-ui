/** True for elements where typing text is the expected input. Duck-typed so it works with any node. */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false
  const element = target as { tagName?: unknown; isContentEditable?: unknown; getAttribute?: (name: string) => string | null }
  const tag = typeof element.tagName === 'string' ? element.tagName.toLowerCase() : ''
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return true
  if (element.isContentEditable === true) return true
  const role = typeof element.getAttribute === 'function' ? element.getAttribute('role') : null
  return role === 'textbox' || role === 'combobox' || role === 'searchbox'
}

export interface KeyLike {
  readonly key: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly altKey: boolean
  readonly shiftKey: boolean
  readonly defaultPrevented?: boolean
  readonly isComposing?: boolean
}

/** Mod+K anywhere, `/` outside text entry. Never fires during IME composition. */
export function isSearchShortcut(event: KeyLike, editable: boolean): boolean {
  if (event.defaultPrevented || event.isComposing) return false
  const mod = (event.metaKey || event.ctrlKey) && !(event.metaKey && event.ctrlKey)
  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') return true
  return event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !editable
}

/** `⌘K` on Apple platforms, `Ctrl K` elsewhere. */
export function shortcutLabel(platform: string | undefined): string {
  return /mac|iphone|ipad|ipod/i.test(platform ?? '') ? '⌘K' : 'Ctrl K'
}
