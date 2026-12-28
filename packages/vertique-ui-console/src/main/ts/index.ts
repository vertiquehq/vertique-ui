import { defineElement } from '@vertique/ui-core'
import { VertiqueConsole } from './console.js'

export { OVERVIEW_ID } from './views.js'
export { createSessionSavedViewStore } from './saved-views.js'
export type {
  ConsoleCommand,
  ConsoleElement,
  ConsoleElementEventMap,
  ConsoleOverviewRefreshDetail,
  ConsoleParamsChangedDetail,
  ConsoleViewSelectedDetail,
  ConsoleIntent,
  ConsoleOverviewCard,
  ConsoleRoute,
  ConsoleRouteLimits,
  ConsoleSavedView,
  ConsoleSavedViewStore,
  ConsoleViewContainer
} from './types.js'

/** Defines `<vertique-console>`. Safe to call more than once. */
export function registerConsole(): void {
  defineElement('vertique-console', VertiqueConsole)
}
