import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import ts from 'typescript'

const options = {
  module: ts.ModuleKind.NodeNext, target: ts.ScriptTarget.ES2022,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  types: [], strict: true, noUncheckedSideEffectImports: true, skipLibCheck: false, noEmit: true,
}
const foundation = [
  '@vertique/ui-core', '@vertique/ui-i18n', '@vertique/ui-design', '@vertique/ui-components',
  '@vertique/ui-table', '@vertique/ui-forms', '@vertique/ui-console',
]

// Opt-in type-only entries for a host framework. Only these files may import that framework.
const frameworkModules = { react: ['react'], vue: ['vue'], svelte: ['svelte/elements'] }

function publicEntries(modules, packages, frameworks) {
  const entries = []
  for (const name of packages) {
    const pkg = JSON.parse(readFileSync(join(modules, name, 'package.json'), 'utf8'))
    if (pkg.name !== name) throw Error('Unexpected package at ' + name)
    const peers = Object.keys(pkg.peerDependencies ?? {})
    if (peers.length) throw Error(name + ' requires peers: ' + peers.join(', '))
    const before = entries.length
    // The declared entry files a framework entry may import, relative to dist.
    const own = new Set(Object.entries(pkg.exports ?? {}).flatMap(([key, target]) =>
      typeof target?.types === 'string' && /^\.\/dist\/[\w-]+\.d\.ts$/.test(target.types) &&
        !Object.hasOwn(frameworkModules, key.slice(2)) ? ['./' + target.types.slice(7).replace(/\.d\.ts$/, '.js')] : []))
    for (const [key, target] of Object.entries(pkg.exports ?? {})) {
      const framework = key.slice(2)
      if (key.startsWith('./') && Object.hasOwn(frameworkModules, framework)) {
        if (Object.keys(target ?? {}).join(',') !== 'types' || target.types !== './dist/' + framework + '.d.ts') {
          throw Error(name + ' needs a types-only ' + key + ' export')
        }
        frameworks.push({ name, framework, file: join(modules, name, target.types), own })
        continue
      }
      if (key.endsWith('.css') && typeof target === 'string' && target.endsWith('.css')) continue
      // Only a single ESM type target is supported. Never silently skip a second
      // declaration branch selected by require, browser or another condition.
      if (pkg.type !== 'module' || key.includes('*') || typeof target?.types !== 'string' ||
          typeof target.import !== 'string' || Object.keys(target).join(',') !== 'types,import') {
        throw Error(name + ' needs explicit ESM types and import targets: ' + key)
      }
      entries.push(name + key.slice(1))
    }
    if (before === entries.length) throw Error('No typed exports in ' + name)
  }
  if (!entries.length) throw Error('No packages to inspect')
  return entries
}

// Compile from a consumer outside the workspace. Collect the edges TypeScript actually
// resolves, including re-exports, import types and the bases of exported classes.
function declarations(root, packages, entries, examples) {
  const sources = new Map(Object.entries(examples).map(([file, imports]) => [join(root, file), imports]))
  const modules = join(root, 'node_modules')
  const owned = new Set([...packages, ...foundation])
  const local = file => {
    const path = relative(modules, file).split(sep).join('/')
    const name = path.split('/').slice(0, path.startsWith('@') ? 2 : 1).join('/')
    return owned.has(name) && !path.includes('/node_modules/') ? path : undefined
  }
  const input = join(root, 'portability.mts')
  const source = entries.map((id, i) => 'export * as p' + i + ' from ' + JSON.stringify(id)).join('\n')
  const host = ts.createCompilerHost(options)
  const read = host.readFile
  host.readFile = file => file === input ? source : read(file)
  const roots = new Map()
  const graph = new Map()
  host.resolveModuleNameLiterals = (literals, file, redirected, opts, containing) =>
    literals.map(literal => {
      const mode = ts.getModeForUsageLocation(containing, literal, opts)
      const result = ts.resolveModuleName(literal.text, file, opts, host, undefined, redirected, mode)
      if (sources.has(file) && !sources.get(file).includes(literal.text)) {
        throw Error('Consumer must import a public entry: ' + literal.text)
      }
      const target = result.resolvedModule?.resolvedFileName
      if (!target) {
        if (file === input || local(file) || sources.has(file)) throw Error('Unresolved import: ' + literal.text)
        return result
      }
      const to = local(target)
      if (file === input) {
        if (!to || !/\.d\.[cm]?ts$/.test(to)) throw Error('Missing packed declaration for ' + literal.text)
        roots.set(literal.text, to)
      } else if (local(file)) {
        const from = local(file)
        if (!graph.has(from)) graph.set(from, [])
        graph.get(from).push({ to, id: literal.text })
      }
      return result
    })
  const program = ts.createProgram([input, ...sources.keys()], options, host)
  const diagnostics = ts.getPreEmitDiagnostics(program)
  if (diagnostics.length) throw Error(ts.formatDiagnostics(diagnostics, host))
  const files = new Map()
  for (const file of program.getSourceFiles()) {
    const path = local(file.fileName)
    if (!path && !sources.has(file.fileName)) continue
    // A reference directive bypasses module exports and the normal resolution graph.
    if (file.typeReferenceDirectives.length || file.referencedFiles.length) {
      throw Error('Unexpected declaration reference in ' + (path ?? file.fileName))
    }
    if (path) files.set(path, file)
  }
  return { roots, graph, files }
}

// Freeze only the declarations on paths to existing vendor imports. Changing a
// signature in one of those files must be reviewed even if the import is unchanged.
function findings(entry, { roots, graph, files }) {
  const start = roots.get(entry)
  if (!start) throw Error('Unresolved entry: ' + entry)
  const parents = new Map([[start, new Set()]])
  const vendors = new Map()
  for (const file of parents.keys()) {
    for (const { to, id } of graph.get(file) ?? []) {
      if (!to) {
        if (!vendors.has(id)) vendors.set(id, new Set())
        vendors.get(id).add(file)
      } else {
        if (!parents.has(to)) parents.set(to, new Set())
        parents.get(to).add(file)
      }
    }
  }
  const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed })
  return Array.from(vendors, ([vendor, paths]) => {
    const direct = [...paths].sort()
    for (const file of paths) for (const parent of parents.get(file)) paths.add(parent)
    const hash = createHash('sha256')
    for (const file of [...paths].sort()) hash.update(file + '\n' + printer.printFile(files.get(file)))
    return { key: vendor + ' ' + hash.digest('hex'), direct }
  })
}

// A framework entry is a module that only augments its own framework, with type imports of the
// package's entries. It is never reachable from an index declaration.
function checkFramework({ name, framework, file, own }, errors) {
  let text
  try { text = readFileSync(file, 'utf8') } catch { errors.push(name + ': missing ' + framework + ' declaration file'); return }
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const allowed = frameworkModules[framework]
  let module = false
  const reject = (what, id) => errors.push(name + ' ./' + framework + ': ' + what + ' ' + id)
  for (const node of source.statements) {
    if (ts.isImportDeclaration(node)) {
      const id = node.moduleSpecifier.text
      if (!node.importClause?.isTypeOnly) reject('must use import type for', id)
      else if (!allowed.includes(id) && !own.has(id)) reject('may not import', id)
    } else if (ts.isModuleDeclaration(node)) {
      if (!allowed.includes(node.name.text)) reject('may not augment', node.name.text)
    } else if (ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier || node.exportClause?.elements.length) reject('may only contain', 'export {}')
      else module = true
    } else if (!ts.isTypeAliasDeclaration(node)) {
      reject('contains an unexpected statement', ts.SyntaxKind[node.kind])
    }
  }
  if (!module) errors.push(name + ' ./' + framework + ': must be a module with export {}')
  // Inline type imports and reference directives bypass the import checks above.
  const references = [...source.referencedFiles, ...source.typeReferenceDirectives, ...source.libReferenceDirectives]
  if (references.length) reject('may not use a reference directive:', references.map(ref => ref.fileName).join(', '))
  ts.forEachChild(source, function visit(node) {
    if (ts.isImportTypeNode(node)) reject('may not use an inline import type', node.getText(source))
    ts.forEachChild(node, visit)
  })
}

/** Audit extracted packages. Strict mode never accepts a migration baseline. */
export function checkPortability({ root, packages, examples = {}, baseline = {}, strict = false }) {
  root = realpathSync(root)
  const frameworks = []
  const entries = publicEntries(join(root, 'node_modules'), packages, frameworks)
  const data = declarations(root, packages, entries, examples)
  const errors = []
  const known = []
  for (const entry of frameworks) checkFramework(entry, errors)
  for (const entry of entries) {
    const expected = new Set(strict ? [] : baseline[entry] ?? [])
    for (const { key, direct } of findings(entry, data)) {
      if (!expected.delete(key)) errors.push(entry + ' -> ' + key + ' via ' + direct.join(', '))
      else known.push(entry)
    }
    if (expected.size) errors.push('Stale portability baseline for ' + entry)
  }
  for (const id of Object.keys(baseline)) if (!entries.includes(id)) errors.push('Missing baselined entry: ' + id)
  if (errors.length) throw Error('Public API portability failed:\n' + errors.join('\n'))
  console.log('Checked ' + entries.length + ' packed type entries.' +
    (known.length ? ' Existing vendor dependencies: ' + known.join(', ') : ' No vendor types.'))
}
