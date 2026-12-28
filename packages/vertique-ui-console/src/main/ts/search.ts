import type { FormatMessage, ViewDescriptor } from '@vertique/ui-core'
import type { ConsoleRouteLimits, ConsoleCommand, ConsoleSavedView } from './types.js'
import { OVERVIEW_ID, isSafeViewId } from './views.js'
import { sanitizeParams, type Params } from './routing.js'
import { consoleMessages } from './messages.js'


export type EntryAction =
  | { readonly type: 'navigate'; readonly view: string; readonly params: Params }
  | { readonly type: 'run'; readonly run: () => void | Promise<void> }
  | { readonly type: 'save-view' }

export interface SearchEntry {
  readonly id: string
  readonly kind: 'destination' | 'saved' | 'command' | 'action'
  readonly label: string
  readonly description?: string
  readonly group?: string
  readonly keywords: readonly string[]
  readonly action: EntryAction
}

const COMMAND_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/

/** Host commands the caller may use. Invalid, duplicate and forbidden ones never appear. */
export function permittedCommands(
  commands: unknown,
  openable: ReadonlySet<string>,
  can: (action: string) => boolean
): ConsoleCommand[] {
  if (!Array.isArray(commands)) return []
  const seen = new Set<string>()
  const result: ConsoleCommand[] = []
  for (const candidate of commands as unknown[]) {
    const command = candidate as Partial<ConsoleCommand> | null
    if (!command || typeof command !== 'object') continue
    if (typeof command.id !== 'string' || !COMMAND_ID.test(command.id) || seen.has(command.id)) continue
    if (typeof command.label !== 'string' || command.label.trim() === '') continue
    const hasView = command.view !== undefined
    if (hasView && (!isSafeViewId(command.view) || !openable.has(command.view))) continue
    if (hasView === (command.run !== undefined)) continue
    if (!hasView && typeof command.run !== 'function') continue
    if (command.requires !== undefined && !Array.isArray(command.requires)) continue
    try {
      if (!(command.requires ?? []).every((action) => typeof action === 'string' && can(action) === true)) continue
    } catch {
      continue
    }
    seen.add(command.id)
    result.push(command as ConsoleCommand)
  }
  return result
}

export interface BuildInput {
  readonly routeLimits?: ConsoleRouteLimits | undefined
  readonly formatMessage: FormatMessage
  readonly destinations: readonly Pick<ViewDescriptor, 'id' | 'label' | 'group'>[]
  readonly saved: readonly ConsoleSavedView[]
  readonly commands: readonly ConsoleCommand[]
  readonly canSaveCurrent: boolean
}

/** Everything the palette may offer, in a stable order. */
export function buildEntries(input: BuildInput): SearchEntry[] {
  const { formatMessage } = input
  const entries: SearchEntry[] = [{
    id: `go:${OVERVIEW_ID}`,
    kind: 'destination',
    label: formatMessage(consoleMessages.go, { name: formatMessage(consoleMessages.overview) }),
    keywords: [formatMessage(consoleMessages.overview)],
    action: { type: 'navigate', view: OVERVIEW_ID, params: {} }
  }]
  for (const view of input.destinations) {
    entries.push({
      id: `go:${view.id}`,
      kind: 'destination',
      label: formatMessage(consoleMessages.go, { name: view.label }),
      ...(view.group ? { group: view.group } : {}),
      keywords: [view.label],
      action: { type: 'navigate', view: view.id, params: {} }
    })
  }
  for (const saved of input.saved) {
    entries.push({
      id: `saved:${saved.id}`,
      kind: 'saved',
      label: formatMessage(consoleMessages.openSaved, { name: saved.label }),
      keywords: [saved.label],
      action: { type: 'navigate', view: saved.view, params: sanitizeParams(saved.params, input.routeLimits) }
    })
  }
  for (const command of input.commands) {
    const run = command.run
    entries.push({
      id: `cmd:${command.id}`,
      kind: 'command',
      label: command.label.trim(),
      ...(command.description ? { description: command.description } : {}),
      ...(command.group ? { group: command.group } : {}),
      keywords: command.keywords ?? [],
      action: command.view !== undefined
        ? { type: 'navigate', view: command.view, params: sanitizeParams(command.params, input.routeLimits) }
        : { type: 'run', run: run as () => void | Promise<void> }
    })
  }
  if (input.canSaveCurrent) {
    entries.push({
      id: 'action:save-view',
      kind: 'action',
      label: formatMessage(consoleMessages.saveCurrent),
      keywords: [formatMessage(consoleMessages.bookmark), formatMessage(consoleMessages.pin)],
      action: { type: 'save-view' }
    })
  }
  return entries
}

export function normalizeText(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase()
}

function score(entry: SearchEntry, tokens: readonly string[]): number {
  const label = normalizeText(entry.label)
  const words = label.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const secondary = normalizeText([...entry.keywords, entry.description ?? '', entry.group ?? ''].join(' '))
  let total = 0
  for (const token of tokens) {
    if (label.startsWith(token)) total += 40
    else if (words.some((word) => word.startsWith(token))) total += 30
    else if (label.includes(token)) total += 20
    else if (secondary.includes(token)) total += 10
    else return -1
  }
  return total
}

/** All-tokens match, best first, original order within a score. Empty query keeps everything. */
export function rankEntries(entries: readonly SearchEntry[], query: string, limit = 50): SearchEntry[] {
  const tokens = normalizeText(query).split(/\s+/u).filter(Boolean)
  if (tokens.length === 0) return entries.slice(0, limit)
  return entries
    .map((entry, index) => ({ entry, index, value: score(entry, tokens) }))
    .filter((item) => item.value >= 0)
    .sort((a, b) => b.value - a.value || a.index - b.index)
    .slice(0, limit)
    .map((item) => item.entry)
}

/** Moves a wrapped active index. Empty lists have no active entry. */
export function moveIndex(current: number, delta: number, length: number): number {
  if (length <= 0) return -1
  if (current < 0) return delta > 0 ? 0 : length - 1
  return (current + delta + length) % length
}
