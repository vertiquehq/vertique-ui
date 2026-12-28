// The console is not part of the standalone hosts, so its typed entries are proven here, before the
// console pack is removed from the clean consumer. Every `@ts-expect-error` line must fail to compile.
import type { ConsoleElement, ConsoleElementEventMap } from '@vertique/ui-console'
import type {} from '@vertique/ui-console/svelte'
import type {} from '@vertique/ui-console/vue'
import type { SvelteHTMLElements } from 'svelte/elements'
import type { GlobalComponents } from 'vue'

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false
const assert = <T extends true>(): T | undefined => undefined

export function plain(): void {
  const element = document.createElement('vertique-console')
  assert<Equal<typeof element, ConsoleElement>>()
  element.addEventListener('vertique-view-selected', event => {
    const id: string = event.detail.id
    const params: Readonly<Record<string, string>> | undefined = event.detail.params
    void id, params
  })
  element.addEventListener('vertique-overview-refresh', event => { const id: string = event.detail.id; void id })
  // @ts-expect-error The refresh detail only names a card.
  element.addEventListener('vertique-overview-refresh', event => event.detail.view)
  element.shortcuts = false
  // @ts-expect-error A misspelled property.
  element.shortcutz = false
}

type Emit = InstanceType<GlobalComponents['vertique-console']>['$emit']
type Props = InstanceType<GlobalComponents['vertique-console']>['$props']

export function vue(): void {
  const props: Props = { views: [], shortcuts: false }
  void props
  // @ts-expect-error A misspelled property.
  const misspelled: Props = { viewz: [] }
  void misspelled
  const emit = null as unknown as Emit
  emit('vertique-view-selected', null as unknown as ConsoleElementEventMap['vertique-view-selected'])
  // @ts-expect-error The detail must match: `id` is text.
  emit('vertique-view-selected', null as unknown as CustomEvent<{ id: number }>)
  // @ts-expect-error The console fires no such event.
  emit('vertique-console-nope', null as unknown as CustomEvent<unknown>)
}

export function svelte(): void {
  type Attributes = SvelteHTMLElements['vertique-console']
  assert<'views' extends keyof Attributes ? true : false>()
  assert<'onvertique-view-selected' extends keyof Attributes ? true : false>()
  const attributes = null as unknown as Attributes
  assert<Equal<Parameters<NonNullable<(typeof attributes)['onvertique-view-selected']>>[0], ConsoleElementEventMap['vertique-view-selected']>>()
}
