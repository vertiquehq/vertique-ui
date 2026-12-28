import type { ConsoleRouteLimits, ConsoleSavedView, ConsoleSavedViewStore } from './types.js'
import { isSafeViewId } from './views.js'
import { sanitizeParams, type Params } from './routing.js'

export const MAX_LABEL = 60
export const MAX_SAVED = 50

const SAVED_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/

export type LabelResult =
  | { readonly ok: true; readonly label: string }
  | { readonly ok: false; readonly reason: 'empty' | 'tooLong' | 'duplicate' | 'full' }

/** Collapses whitespace and checks length and uniqueness (case-insensitive). */
export function checkLabel(raw: unknown, existing: readonly ConsoleSavedView[], ignoreId?: string): LabelResult {
  const label = typeof raw === 'string' ? raw.replace(/\s+/gu, ' ').trim() : ''
  if (label === '') return { ok: false, reason: 'empty' }
  if (Array.from(label).length > MAX_LABEL) return { ok: false, reason: 'tooLong' }
  const folded = label.toLocaleLowerCase()
  if (existing.some((view) => view.id !== ignoreId && view.label.toLocaleLowerCase() === folded)) return { ok: false, reason: 'duplicate' }
  if (!ignoreId && existing.length >= MAX_SAVED) return { ok: false, reason: 'full' }
  return { ok: true, label }
}

/** Drops malformed entries from host storage. Never trusts what it loads. */
export function sanitizeSavedViews(raw: unknown, limits?: ConsoleRouteLimits): ConsoleSavedView[] {
  if (!Array.isArray(raw)) return []
  const result: ConsoleSavedView[] = []
  const ids = new Set<string>()
  for (const candidate of raw as unknown[]) {
    if (result.length >= MAX_SAVED) break
    const item = candidate as Partial<ConsoleSavedView> | null
    if (!item || typeof item !== 'object') continue
    if (typeof item.id !== 'string' || !SAVED_ID.test(item.id) || ids.has(item.id)) continue
    if (!isSafeViewId(item.view)) continue
    const label = checkLabel(item.label, [])
    if (!label.ok) continue
    ids.add(item.id)
    result.push({ id: item.id, label: label.label, view: item.view, params: sanitizeParams(item.params, limits) })
  }
  return result
}

/** Saved views whose destination is the overview or a currently permitted view. */
export function visibleSavedViews(saved: readonly ConsoleSavedView[], openable: ReadonlySet<string>): ConsoleSavedView[] {
  return saved.filter((view) => openable.has(view.view))
}

let counter = 0
export function newSavedViewId(): string {
  const uuid = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.()
  counter += 1
  return `sv-${uuid ?? `${Date.now().toString(36)}-${counter}`}`
}

export function createSavedView(
  label: string,
  view: string,
  params: Params,
  existing: readonly ConsoleSavedView[],
  makeId: () => string = newSavedViewId
): { ok: true; view: ConsoleSavedView } | { ok: false; reason: Exclude<LabelResult, { ok: true }>['reason'] | 'invalidView' } {
  if (!isSafeViewId(view)) return { ok: false, reason: 'invalidView' }
  const checked = checkLabel(label, existing)
  if (!checked.ok) return { ok: false, reason: checked.reason }
  return { ok: true, view: { id: makeId(), label: checked.label, view, params: sanitizeParams(params) } }
}

/** Session memory: the default store, lost with the element. */
export function createSessionSavedViewStore(): ConsoleSavedViewStore {
  let items: ConsoleSavedView[] = []
  return {
    load: () => items.map((item) => ({ ...item })),
    save: (view) => {
      items = [...items.filter((item) => item.id !== view.id), { ...view }]
    },
    remove: (id) => {
      items = items.filter((item) => item.id !== id)
    }
  }
}
