import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { build } from 'vite'
import ts from 'typescript'
import { writeElements } from './elements.mjs'
import { frameworkExports, writeFrameworkEntries } from './frameworks.mjs'
import { collectMessages, extractCatalogue, precompileMessages, stringDefaults } from './messages.mjs'

const foundation = '@vertique/'
const CATALOGUE = 'messages.en.json'
const assetRoot = pack => join(pack.dir, 'dist-java/META-INF/vertique-ui', pack.slug)
const litImport = id => id === 'lit' || id.startsWith('lit/')
const subpath = entry => entry === 'index' ? '.' : './' + entry
// Development tools are never runtime dependencies of a pack.
const tools = ['ui-build', 'ui-testing']

// Browser modules cannot resolve bare npm names. Link the same emitted graph to
// sibling asset packs. Bind each Lit entry once, including lazy directive modules.
// The foundation owns the shared runtime files.
const runtime = new Map([
  ['runtime-lit', 'lit'],
  ['runtime-lit-async-directive', 'lit/async-directive.js'],
  ...['class-map', 'if-defined', 'live', 'repeat'].map(name =>
    ['runtime-lit-directives-' + name, 'lit/directives/' + name + '.js'])
])

async function library(dir, entry, outDir, external, plugins = []) {
  await build({
    root: dir, configFile: false, logLevel: 'warn', publicDir: false, plugins,
    // Library builds retain Node environment checks by default. These modules also run directly in browsers.
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      lib: { entry, formats: ['es'] }, outDir, target: 'es2022', minify: false,
      emptyOutDir: false, sourcemap: false,
      rolldownOptions: {
        external, preserveEntrySignatures: 'strict',
        output: {
          entryFileNames: '[name].js', chunkFileNames: 'chunk-[hash].js',
          // Keep examples in declarations only. Imports in third-party JSDoc are not pack dependencies.
          comments: { legal: true, annotation: true, jsdoc: false },
        },
      },
    },
  })
}

export async function buildPackages({ root, packages, version, elements = {}, names = [], themeCss }) {
  const core = packages.get('ui-core')
  const runtimeFile = new Map([...runtime].map(([file, id]) => [id, file]))
  const config = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile).config
  for (const slug of Object.keys(elements)) if (!packages.has(slug)) throw new Error('Elements for unknown package ' + slug)
  if (themeCss !== undefined && !packages.has('ui-design')) throw new Error('Theme CSS needs the ui-design package')

  // Without a local core, siblings come from the pinned installed foundation.
  const installed = new Map()
  function pinned(slug) {
    if (!installed.has(slug)) {
      let pkg
      try {
        pkg = JSON.parse(readFileSync(join(root, 'node_modules', foundation, slug, 'package.json'), 'utf8'))
      } catch {
        throw new Error('Unknown foundation package ' + slug)
      }
      if (pkg.version !== version) throw new Error('Foundation version mismatch: ' + slug)
      installed.set(slug, pkg)
    }
    return installed.get(slug)
  }

  const selected = new Set()
  const visiting = []
  function select(pack) {
    if (selected.has(pack)) return
    if (visiting.includes(pack)) throw new Error('Dependency cycle: ' + [...visiting, pack].map(p => p.slug).join(' -> '))
    visiting.push(pack)
    if (pack.pkg.version !== version) throw new Error('Mixed release: ' + pack.slug)
    for (const [id, range] of Object.entries(pack.pkg.dependencies ?? {})) {
      if (!id.startsWith(foundation)) continue
      const slug = id.split('/')[1]
      if (range !== version) throw new Error('Unpinned dependency: ' + pack.slug + ' -> ' + id)
      const local = packages.get(slug)
      if (local?.npmOnly || (!local && tools.includes(slug))) throw new Error('Development tool as runtime dependency: ' + id)
      if (local) select(local)
      else if (core) throw new Error('Unknown dependency: ' + id)
      else pinned(slug)
    }
    visiting.pop()
    selected.add(pack)
  }
  if (core) select(core)
  for (const name of names.length ? names : packages.keys()) {
    if (!packages.has(name)) throw new Error('Unknown package ' + name)
    select(packages.get(name))
  }

  function declarations({ dir, entries }) {
    // Resolve dependency declarations from their built package alongside the consumer.
    const source = join(dir, 'src/main/ts')
    const { options } = ts.convertCompilerOptionsFromJson({
      ...config.compilerOptions, paths: {}, noEmit: false, declaration: true,
      emitDeclarationOnly: true, rootDir: source, outDir: join(dir, 'dist'), types: [],
    }, root)
    const program = ts.createProgram(Object.values(entries), options)
    const diagnostics = ts.getPreEmitDiagnostics(program).concat(program.emit().diagnostics)
    if (diagnostics.length) {
      throw new Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
        getCurrentDirectory: () => root, getNewLine: () => '\n', getCanonicalFileName: s => s,
      }))
    }
    return program
  }

  function link(source, pack) {
    const prefix = pack === core ? './' : '../ui-core/'
    const file = ts.createSourceFile('asset.js', source, ts.ScriptTarget.Latest)
    const imports = []
    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier) imports.push(node.moduleSpecifier)
      } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const [ref] = node.arguments
        if (!ref || !ts.isStringLiteralLike(ref)) throw new Error('Non-literal import in ' + pack.slug)
        imports.push(ref)
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
    // Replace from right to left so earlier source offsets stay valid.
    for (const ref of imports.reverse()) {
      const id = ref.text
      if (id.startsWith('./')) continue
      let path
      if (id.startsWith(foundation)) {
        const parts = id.split('/')
        const [, slug, entry = 'index'] = parts
        if (parts.length > 3 || pack.pkg.dependencies?.[foundation + slug] !== version) {
          throw new Error('Undeclared package import: ' + id)
        }
        const local = packages.get(slug)
        if (local ? local.npmOnly || !local.entries[entry] : !pinned(slug).exports?.[subpath(entry)]) {
          throw new Error('Unpublished package entry: ' + id)
        }
        path = '../' + slug + '/' + entry + '.js'
      } else if (litImport(id)) {
        const file = runtimeFile.get(id)
        if (file === undefined) throw new Error('Declare the shared runtime entry for ' + id)
        path = prefix + file + '.js'
      } else {
        throw new Error('Unlinked external module: ' + id)
      }
      source = source.slice(0, ref.getStart(file)) + JSON.stringify(path) + source.slice(ref.end)
    }
    return source
  }

  // The English source catalogue of a package's built-in messages, extracted from its descriptors.
  async function writeCatalogue(pack, dist) {
    const { problems } = collectMessages(pack.dir)
    if (problems.length) throw new Error(pack.slug + ': invalid messages\n - ' + problems.join('\n - '))
    const catalogue = extractCatalogue(pack.dir)
    if (Object.keys(catalogue).length) await writeFile(join(dist, 'messages.en.json'), JSON.stringify(catalogue, null, 2) + '\n')
  }

  // Every emitted module, in dist and in the Java assets, holds its default messages parsed, never as text.
  function assertPrecompiled(pack, dir) {
    const text = stringDefaults(dir)
    if (text.length) throw new Error(pack.slug + ': an English defaultMessage is still text in ' + text.join(', ') + '. Declare messages with defineMessages or defineMessage.')
  }

  async function buildPackage(pack) {
    const { dir, entries, slug, pkg } = pack
    const dist = join(dir, 'dist')
    const target = assetRoot(pack)
    await Promise.all([dist, target].map(path => rm(path, { force: true, recursive: true })))
    const plugins = [precompileMessages()]
    if (slug !== 'ui-i18n') plugins.push({
      name: 'exclude-icu-runtime',
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue
          for (const id of Object.keys(chunk.modules)) {
            if ((slug === 'ui-time' || slug === 'ui-forms') &&
                /node_modules\/(?:temporal-polyfill|@js-temporal\/polyfill|atomico|cally)\//.test(id)) {
              throw new Error(slug + ': unexpected bundled time dependency ' + id)
            }
            if (/node_modules\/(?:@formatjs|intl-messageformat)\//.test(id)) {
              throw new Error(slug + ': unexpected bundled ICU dependency ' + id)
            }
          }
        }
      },
    })
    await library(dir, entries, dist, id => litImport(id) || id.startsWith(foundation), plugins)
    await writeCatalogue(pack, dist)
    assertPrecompiled(pack, dist)
    const program = declarations(pack)
    if (pack.npmOnly) return
    await mkdir(target, { recursive: true })
    const declared = elements[slug]
    if (Boolean(declared) !== (pkg.customElements === 'dist/custom-elements.json')) {
      throw new Error(slug + ': element declarations and the customElements field disagree')
    }
    if (!declared && frameworkExports(slug, pkg).length) {
      throw new Error(slug + ': a framework export needs the package to declare elements')
    }
    if (declared) {
      const model = await writeElements(pack, program, declared)
      await writeFrameworkEntries(pack, model)
    }
    if (slug === 'ui-design' && themeCss !== undefined) {
      await Promise.all([dist, target].map(dir => writeFile(join(dir, 'theme.css'), themeCss)))
    }
    for (const name of await readdir(dist)) {
      if (!name.endsWith('.js')) continue
      const code = await readFile(join(dist, name), 'utf8')
      await writeFile(join(target, name), link(code, pack))
    }
    assertPrecompiled(pack, target)
    // The English source catalogue travels with the pack, so a Java host can hand it to translators or verify a pack.
    if (existsSync(join(dist, CATALOGUE))) await writeFile(join(target, CATALOGUE), await readFile(join(dist, CATALOGUE)))
  }

  async function manifest(pack) {
    const dir = assetRoot(pack)
    const lines = ['format=1', 'name=' + pack.slug, 'version=' + pack.pkg.version,
      'coreMajor=' + version.split('.')[0]]
    const requires = Object.keys(pack.pkg.dependencies ?? {}).filter(id => id.startsWith(foundation)).map(id => id.split('/')[1])
    if (requires.length) lines.push('requires=' + requires.join(','))
    for (const file of (await readdir(dir)).sort()) {
      if (!(pack.slug === 'ui-design' && file === 'theme.css') && file !== CATALOGUE && !/^[\w.-]+\.js$/.test(file)) throw new Error('Unexpected asset: ' + file)
      const bytes = await readFile(join(dir, file))
      lines.push('sha256.' + file + '=' + createHash('sha256').update(bytes).digest('hex'))
    }
    await writeFile(join(dir, 'manifest.properties'), lines.join('\n') + '\n')
    console.log(relative(root, dir), lines.length - 4, 'assets')
  }

  for (const pack of selected) await buildPackage(pack)
  if (core) {
    const entries = Object.fromEntries([...runtime].map(([file]) => [file, resolve(core.dir, file + '.js')]))
    const imports = new Map([...runtime].map(([file, id]) => [entries[file], id]))
    await library(core.dir, entries, assetRoot(core), [], [{
      name: 'shared-lit-runtime',
      resolveId: id => imports.has(id) ? id : null,
      load: id => imports.has(id) ? 'export * from ' + JSON.stringify(imports.get(id)) : null,
    }])
  }
  for (const pack of selected) if (!pack.npmOnly) await manifest(pack)
}
