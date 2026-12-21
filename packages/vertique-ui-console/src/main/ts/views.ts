import type { ViewDescriptor } from '@vertique/ui-core'

/** Id of the built-in overview. Host views cannot use it. */
export const OVERVIEW_ID = 'overview'

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/

export function isSafeViewId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_ID.test(id)
}

export type ViewIssueCode = 'invalid-descriptor' | 'invalid-id' | 'reserved-id' | 'duplicate-id' | 'invalid-label'

export interface ViewIssue {
  readonly code: ViewIssueCode
  readonly id: string
}

/** Keeps the usable descriptors in order and reports the rest. Never throws. */
export function normalizeViews(views: unknown): { views: readonly ViewDescriptor[]; issues: readonly ViewIssue[] } {
  const kept: ViewDescriptor[] = []
  const issues: ViewIssue[] = []
  if (!Array.isArray(views)) return { views: kept, issues }
  const seen = new Set<string>()
  for (const candidate of views as unknown[]) {
    const view = candidate as Partial<ViewDescriptor> | null
    if (!view || typeof view !== 'object' || typeof view.mount !== 'function' || !Array.isArray(view.requires)
      || !view.requires.every((action) => typeof action === 'string')) {
      issues.push({ code: 'invalid-descriptor', id: typeof view?.id === 'string' ? view.id : '' })
      continue
    }
    if (!isSafeViewId(view.id)) { issues.push({ code: 'invalid-id', id: String(view.id) }); continue }
    if (view.id === OVERVIEW_ID) { issues.push({ code: 'reserved-id', id: view.id }); continue }
    if (typeof view.label !== 'string' || view.label.trim() === '') { issues.push({ code: 'invalid-label', id: view.id }); continue }
    if (seen.has(view.id)) { issues.push({ code: 'duplicate-id', id: view.id }); continue }
    seen.add(view.id)
    kept.push(view as ViewDescriptor)
  }
  return { views: kept, issues }
}

/** Every required action must be granted. A throwing check counts as a denial. */
export function isPermitted(view: Pick<ViewDescriptor, 'requires'>, can: (action: string) => boolean): boolean {
  try {
    return view.requires.every((action) => can(action) === true)
  } catch {
    return false
  }
}

export function permittedViews(views: readonly ViewDescriptor[], can: (action: string) => boolean): ViewDescriptor[] {
  return views.filter((view) => isPermitted(view, can))
}

/** The first permitted view, or the overview when nothing is permitted. */
export function defaultViewId(permitted: readonly ViewDescriptor[]): string {
  return permitted[0]?.id ?? OVERVIEW_ID
}

export type Selection =
  | { readonly kind: 'overview' }
  | { readonly kind: 'view'; readonly view: ViewDescriptor }
  | { readonly kind: 'unavailable'; readonly id: string }

/**
 * Resolves a requested id. Unknown and forbidden ids give the same result so a
 * caller learns nothing about destinations it cannot use.
 */
export function resolveSelection(requested: string | undefined, permitted: readonly ViewDescriptor[]): Selection {
  const id = requested === undefined || requested === '' ? defaultViewId(permitted) : requested
  if (id === OVERVIEW_ID) return { kind: 'overview' }
  const view = permitted.find((candidate) => candidate.id === id)
  return view ? { kind: 'view', view } : { kind: 'unavailable', id }
}

export interface ViewGroup {
  readonly group: string | undefined
  readonly views: readonly ViewDescriptor[]
}

/** Groups by `group`, keeping first-appearance order of groups and of views. */
export function groupViews(views: readonly ViewDescriptor[]): ViewGroup[] {
  const groups: { group: string | undefined; views: ViewDescriptor[] }[] = []
  for (const view of views) {
    const name = typeof view.group === 'string' && view.group.trim() !== '' ? view.group.trim() : undefined
    let entry = groups.find((candidate) => candidate.group === name)
    if (!entry) { entry = { group: name, views: [] }; groups.push(entry) }
    entry.views.push(view)
  }
  return groups
}

/** Up to two initials from a display name. Empty when there is nothing usable. */
export function initials(name: string | undefined): string {
  if (typeof name !== 'string') return ''
  const words = name.trim().split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word))
  const letters = words.map((word) => Array.from(word).find((char) => /[\p{L}\p{N}]/u.test(char)) ?? '')
  const chosen = letters.length > 2 ? [letters[0], letters[letters.length - 1]] : letters
  return chosen.join('').toLocaleUpperCase()
}
