// The catalogue's language choices. They drive one real LocaleContext through its public `update`:
// formats and direction follow the language, and every message falls back to its English source text
// because no translated catalogue is loaded. The `pseudo` choice stretches the English text (see
// `@vertique/ui-testing`) to expose clipping.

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
