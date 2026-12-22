// An opening, closing or self-closing tag marker such as <b>, </b> or <br/>.
const TAG = /^<\/?[A-Za-z][A-Za-z0-9_-]*\s*\/?>/

const ACCENTS: Readonly<Record<string, string>> = {
  a: 'á', e: 'é', i: 'í', o: 'ö', u: 'ü', c: 'ç', n: 'ñ', y: 'ý', s: 'š',
  A: 'Å', E: 'É', O: 'Ö', U: 'Ü'
}

/**
 * Accents selected letters outside `{placeholder}` groups and `<tag>`, `</tag>` and `<tag/>` markers, and pads the
 * text by about 40 percent, so clipping and hard-coded widths show up. Placeholder groups, nested ones included,
 * and tag markers are left untouched. Text with an unclosed group is returned without the padding brackets.
 */
export function pseudo(english: string): string {
  let depth = 0
  let out = ''
  let letters = 0
  let index = 0
  while (index < english.length) {
    if (depth === 0) {
      const tag = TAG.exec(english.slice(index))
      if (tag !== null) {
        out += tag[0]
        index += tag[0].length
        continue
      }
    }
    const code = english.codePointAt(index)!
    const symbol = String.fromCodePoint(code)
    index += symbol.length
    if (symbol === '{') depth += 1
    if (depth === 0) {
      out += ACCENTS[symbol] ?? symbol
      if (/\p{L}/u.test(symbol)) letters += 1
    } else {
      out += symbol
    }
    if (symbol === '}') depth = Math.max(0, depth - 1)
  }
  return depth === 0 && letters > 0 ? `[${out} ${'·'.repeat(Math.ceil(letters * 0.4))}]` : out
}
