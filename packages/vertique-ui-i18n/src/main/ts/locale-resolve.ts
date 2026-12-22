// Language tag handling for the locale context: canonicalization, RFC 4647 lookup, direction, zones.

const RTL_SCRIPTS = new Set(['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr', 'Mend'])
const RTL_LANGUAGES = new Set([
  'ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb', 'ku', 'syr', 'ks', 'nqo'
])

/** Canonical BCP 47 tags in order, skipping invalid tags, wildcards and duplicates. */
export function canonicalLanguages(tags: Iterable<unknown>): string[] {
  const result: string[] = []
  for (const tag of tags) {
    if (typeof tag !== 'string' || tag.length === 0 || tag.length > 64 || tag === '*') {
      continue
    }
    let canonical: string | undefined
    try {
      canonical = Intl.getCanonicalLocales(tag)[0]
    } catch {
      canonical = undefined
    }
    if (canonical !== undefined && !result.includes(canonical)) {
      result.push(canonical)
    }
  }
  return result
}

/** RFC 4647 section 3.4 lookup: the tag, then progressively shorter prefixes. */
export function lookupChain(tag: string): string[] {
  const chain: string[] = []
  const parts = tag.split('-')
  while (parts.length > 0) {
    chain.push(parts.join('-'))
    parts.pop()
    // a single-character subtag (a singleton) is never left dangling at the end
    if (parts.length > 0 && parts[parts.length - 1]!.length === 1) {
      parts.pop()
    }
  }
  return chain
}

/** Every lookup candidate for the preference list, in preference order without duplicates. */
export function lookupCandidates(preferences: readonly string[]): string[] {
  const result: string[] = []
  for (const preference of preferences) {
    for (const candidate of lookupChain(preference)) {
      if (!result.includes(candidate)) {
        result.push(candidate)
      }
    }
  }
  return result
}

export function baseLanguage(tag: string): string {
  const dash = tag.indexOf('-')
  return dash < 0 ? tag : tag.slice(0, dash)
}

export function directionOf(language: string): 'ltr' | 'rtl' {
  try {
    const script = new Intl.Locale(language).maximize().script
    if (script !== undefined) {
      return RTL_SCRIPTS.has(script) ? 'rtl' : 'ltr'
    }
  } catch {
    // fall through to the language table
  }
  return RTL_LANGUAGES.has(baseLanguage(language)) ? 'rtl' : 'ltr'
}

/** Whether the runtime knows the IANA zone. */
export function validTimeZone(zone: string): boolean {
  if (typeof zone !== 'string' || zone.length === 0 || zone.length > 64) {
    return false
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

export function runtimeTimeZone(): string {
  try {
    const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
    if (typeof zone === 'string' && validTimeZone(zone)) {
      return zone
    }
  } catch {
    // fall through
  }
  return 'UTC'
}

export function browserLanguages(): string[] {
  const navigatorLike = (globalThis as { navigator?: { languages?: readonly string[]; language?: string } }).navigator
  if (navigatorLike === undefined) {
    return []
  }
  const list = navigatorLike.languages
  if (Array.isArray(list) && list.length > 0) {
    return [...list]
  }
  return typeof navigatorLike.language === 'string' ? [navigatorLike.language] : []
}
