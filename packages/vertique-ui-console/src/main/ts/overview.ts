import type { ConsoleOverviewCard } from './types.js'
import type { Translate } from './search.js'

/** Cards the caller may see. Malformed, duplicate, forbidden or orphaned cards are dropped. */
export function visibleCards(
  cards: unknown,
  openable: ReadonlySet<string>,
  can: (action: string) => boolean
): ConsoleOverviewCard[] {
  if (!Array.isArray(cards)) return []
  const seen = new Set<string>()
  const result: ConsoleOverviewCard[] = []
  for (const candidate of cards as unknown[]) {
    const card = candidate as Partial<ConsoleOverviewCard> | null
    if (!card || typeof card !== 'object') continue
    if (typeof card.id !== 'string' || card.id === '' || seen.has(card.id)) continue
    if (typeof card.label !== 'string' || card.label.trim() === '') continue
    if (card.view !== undefined && (typeof card.view !== 'string' || !openable.has(card.view))) continue
    if (card.requires !== undefined && !Array.isArray(card.requires)) continue
    try {
      if (!(card.requires ?? []).every((action) => typeof action === 'string' && can(action) === true)) continue
    } catch {
      continue
    }
    seen.add(card.id)
    result.push(card as ConsoleOverviewCard)
  }
  return result
}

export type Figure =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'loaded'; readonly count: number; readonly more: boolean }
  | { readonly kind: 'total'; readonly count: number }

/** Claims only what the host proved: a count without a basis is never a total. */
export function describeFigure(card: ConsoleOverviewCard): Figure {
  if (card.status === 'loading') return { kind: 'loading' }
  if (card.status === 'unavailable') return { kind: 'unavailable' }
  const count = card.count
  if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return { kind: 'unavailable' }
  if (card.basis === 'total' && card.more !== true) return { kind: 'total', count }
  return { kind: 'loaded', count, more: card.more === true }
}

/** Number and wording of a figure. The number is formatted by the caller's locale. */
export function figureText(figure: Figure, t: Translate, format: (n: number) => string): { value: string; basis: string } {
  switch (figure.kind) {
    case 'loading':
      return { value: '…', basis: t('console.figure.loading', 'Loading') }
    case 'unavailable':
      return { value: '–', basis: t('console.figure.unavailable', 'Count unavailable') }
    case 'total':
      return { value: format(figure.count), basis: t('console.figure.total', 'total') }
    case 'loaded':
      return {
        value: format(figure.count),
        basis: figure.more
          ? t('console.figure.loadedMore', 'loaded, more available')
          : t('console.figure.loaded', 'loaded')
      }
  }
}

/** Normalises a host timestamp to epoch milliseconds, or undefined when unusable. */
export function freshness(asOf: unknown): number | undefined {
  const value = asOf instanceof Date ? asOf.getTime() : typeof asOf === 'number' ? asOf : typeof asOf === 'string' ? Date.parse(asOf) : NaN
  return Number.isFinite(value) ? value : undefined
}
