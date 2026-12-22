import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import ts from 'typescript'
import { parse } from '@formatjs/icu-messageformat-parser'
import { transform } from '@formatjs/ts-transformer'

// Built-in messages are declared with `defineMessages` / `defineMessage`. The build
//  - compiles each English default to its parsed form, so nothing is parsed in the browser,
//  - extracts the English source catalogue with `formatjs extract`,
//  - and checks the descriptors: id, English text and a translator description are required.
const require = createRequire(import.meta.url)
const formatjs = join(dirname(require.resolve('@formatjs/cli/package.json')), 'bin/formatjs')
const FUNCTIONS = ['defineMessages', 'defineMessage']
// `defaultMessage: "…"` in any emitted shape: bare or quoted key, any quote or a template literal.
const STRING_DEFAULT = /\bdefaultMessage["']?\s*:\s*["'`]/
const mentionsMessages = code => FUNCTIONS.some(name => code.includes(name + '('))

function sources(dir) {
  const files = []
  const walk = path => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) files.push(full)
    }
  }
  walk(join(dir, 'src/main/ts'))
  return files.sort()
}

// TypeScript compiles each file on its own. `ast: true` replaces every English default message
// by its parsed form; the runtime then formats it without a parser pass.
function compile(code, fileName, onMsgExtracted) {
  return ts.transpileModule(code, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true, isolatedModules: true,
    },
    transformers: { before: [transform({ ast: true, additionalFunctionNames: [], onMsgExtracted })] },
  }).outputText
}

/** A Vite plugin that precompiles the descriptors of every source file that declares messages. */
export function precompileMessages() {
  return {
    name: 'vertique-precompile-messages',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.ts$/.test(id) || id.includes('/node_modules/') || !mentionsMessages(code)) return null
      const output = compile(code, id)
      // A default message must leave here as parsed data. Fail now rather than ship text that is parsed at run time.
      if (STRING_DEFAULT.test(output)) this.error(relative(process.cwd(), id) + ': a defaultMessage was not precompiled; declare it with defineMessages or defineMessage')
      return { code: output, map: null }
    },
  }
}

/** Every descriptor declared in a package, with the problems found while collecting them. */
export function collectMessages(dir) {
  const found = new Map()
  const problems = []
  for (const file of sources(dir)) {
    const code = readFileSync(file, 'utf8')
    if (!mentionsMessages(code)) continue
    const where = relative(dir, file)
    compile(code, file, (_path, messages) => {
      for (const message of messages) {
        const { id, defaultMessage, description } = message
        if (!id || typeof defaultMessage !== 'string' || defaultMessage === '') {
          problems.push(where + ': a message needs an id and an English defaultMessage' + (id ? ' (' + id + ')' : ''))
          continue
        }
        if (typeof description !== 'string' || description.trim() === '') {
          problems.push(where + ': message ' + id + ' needs a description for translators')
        }
        // Core only needs literal, argument and unstyled number nodes.
        if (parse(defaultMessage).some(node => node.type > 2 || (node.type === 2 && node.style))) {
          problems.push(where + ': unsupported English default for ' + id)
        }
        const previous = found.get(id)
        if (previous && (previous.defaultMessage !== defaultMessage || previous.description !== description)) {
          problems.push(where + ': message ' + id + ' is also declared in ' + previous.file + ' with different text or description')
        } else if (!previous) {
          found.set(id, { defaultMessage, description, file: where })
        }
      }
    })
  }
  return { messages: found, problems }
}

/** Runs `formatjs extract` and returns the English catalogue: id to `{ defaultMessage, description }`. */
export function extractCatalogue(dir) {
  const files = sources(dir).filter(file => mentionsMessages(readFileSync(file, 'utf8')))
  if (files.length === 0) return {}
  const out = execFileSync(process.execPath, [
    formatjs, "extract", ...files,
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
  return JSON.parse(out)
}

/**
 * Verifies translated catalogues (flat id to text) against the English source with `formatjs verify`:
 * no unknown placeholders, no missing placeholders, no malformed messages. Returns the problems found.
 */
export function verifyTranslations(english, translations) {
  const dir = mkdtempSync(join(tmpdir(), 'vq-verify-'))
  try {
    const flat = catalogue => Object.fromEntries(Object.entries(catalogue).map(([id, entry]) => [id, typeof entry === 'string' ? entry : entry.defaultMessage]))
    const files = [join(dir, 'en.json')]
    writeFileSync(files[0], JSON.stringify(flat(english)))
    for (const [language, catalogue] of Object.entries(translations)) {
      files.push(join(dir, language + '.json'))
      writeFileSync(files.at(-1), JSON.stringify(flat(catalogue)))
    }
    const result = spawnSync(process.execPath, [formatjs, 'verify', '--source-locale', 'en', '--extra-keys', '--structural-equality', ...files], { encoding: 'utf8' })
    return result.status === 0 ? [] : (result.stdout + result.stderr).split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('---'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export const hasMessages = dir => existsSync(join(dir, 'src/main/ts')) && sources(dir).some(file => mentionsMessages(readFileSync(file, 'utf8')))

/**
 * The emitted `.js` files below a directory that still hold an English default message as text, for example a
 * literal `{ id, defaultMessage }` that never went through `defineMessages`. Built-in messages must ship parsed.
 */
export function stringDefaults(dir) {
  const found = []
  const walk = path => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const full = join(path, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (/\.m?js$/.test(entry.name) && STRING_DEFAULT.test(readFileSync(full, 'utf8'))) found.push(relative(dir, full))
    }
  }
  if (existsSync(dir)) walk(dir)
  return found
}
