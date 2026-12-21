const ACCENTS: Readonly<Record<string, string>> = {
  a: 'á', e: 'é', i: 'í', o: 'ö', u: 'ü', c: 'ç', n: 'ñ', y: 'ý', s: 'š',
  A: 'Å', E: 'É', O: 'Ö', U: 'Ü'
}

/**
 * Accents selected letters outside `{placeholder}` groups and pads the text by about 40 percent, so clipping
 * and hard-coded widths show up. Placeholder groups, nested ones included, are left untouched. Text with
 * an unclosed group is returned without the padding brackets.
 */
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
