// The catalogue's language choices. They drive one real LocaleContext through its public `update`:
// formats and direction follow the language, and every message falls back to its English source text
// because no translated catalogue is loaded. `pseudo` stretches the English text to expose clipping.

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

const ACCENTS: Readonly<Record<string, string>> = { a: 'á', e: 'é', i: 'í', o: 'ö', u: 'ü', c: 'ç', n: 'ñ', A: 'Å', E: 'É', O: 'Ö', U: 'Ü' }

/** Accents every letter outside a `{placeholder}` and pads the text by about 40 percent. */
export function pseudo(english: string): string {
  let depth = 0
  let out = ''
  let letters = 0
  for (const char of english) {
    if (char === '{') depth += 1
    if (depth === 0) {
      out += ACCENTS[char] ?? char
      if (/\p{L}/u.test(char)) letters += 1
    } else {
      out += char
    }
    if (char === '}') depth = Math.max(0, depth - 1)
  }
  return depth === 0 && letters > 0 ? `[${out} ${'·'.repeat(Math.ceil(letters * 0.4))}]` : out
}
