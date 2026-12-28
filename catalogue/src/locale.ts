// The catalogue's language choices. They drive one real LocaleContext through its public `update`:
// formats and direction follow the language, and every message falls back to its English source text
// because no translated catalogue is loaded. The `pseudo` choice stretches the English text (see
// `@vertique/ui-testing`) to expose clipping.

import type { MessageDescriptor } from '@vertique/ui-core'
import { pseudo } from '@vertique/ui-testing'

export interface LanguageChoice {
  readonly value: 'en' | 'fi' | 'ar' | 'pseudo'
  readonly title: string
  readonly languages: readonly string[]
  readonly formatLocale: string
}

export const LANGUAGES: readonly LanguageChoice[] = [
  { value: 'en', title: 'English', languages: ['en'], formatLocale: 'en-GB' },
  { value: 'fi', title: 'Suomi (formats; English text)', languages: ['fi-FI', 'en'], formatLocale: 'fi-FI' },
  { value: 'ar', title: 'العربية (formats, RTL; English text)', languages: ['ar', 'en'], formatLocale: 'ar-EG' },
  { value: 'pseudo', title: 'Pseudo (about 40% longer text)', languages: ['en'], formatLocale: 'en-GB' }
]

export const TIME_ZONES = ['UTC', 'Europe/Helsinki', 'America/New_York', 'Asia/Tokyo'] as const

export function choiceOf(value: string | undefined): LanguageChoice {
  return LANGUAGES.find(choice => choice.value === value) ?? (LANGUAGES[0] as LanguageChoice)
}

type Node = Readonly<Record<string, unknown>>

/** Stretches the literal text of a precompiled message and leaves placeholders, plural branches and tags in place. */
function stretchNodes(nodes: readonly Node[]): Node[] {
  return nodes.map(node => {
    if (node['type'] === 0 && typeof node['value'] === 'string') return { ...node, value: pseudo(node['value']) }
    const children = node['children']
    const options = node['options']
    const next: Record<string, unknown> = { ...node }
    if (Array.isArray(children)) next['children'] = stretchNodes(children as Node[])
    if (typeof options === 'object' && options !== null) {
      next['options'] = Object.fromEntries(Object.entries(options as Record<string, { value: Node[] }>)
        .map(([name, option]) => [name, { ...option, value: stretchNodes(option.value) }]))
    }
    return next
  })
}

/** The pseudo language lengthens the English source, whether the package ships it as text or precompiled. */
export function stretch(descriptor: MessageDescriptor, stretched: boolean): MessageDescriptor {
  if (!stretched) return descriptor
  const { defaultMessage } = descriptor
  return typeof defaultMessage === 'string'
    ? { ...descriptor, defaultMessage: pseudo(defaultMessage) }
    : { ...descriptor, defaultMessage: stretchNodes(defaultMessage) }
}
