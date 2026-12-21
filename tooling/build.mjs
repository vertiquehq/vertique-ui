import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { build, parseAst } from 'vite'
import ts from 'typescript'
import { tokenDeclarations } from '../packages/vertique-ui-design/src/main/ts/visual-tokens.ts'
import { writeElements } from './elements.mjs'
import { root, packages } from './packages.mjs'

const core = packages.get('ui-core')
const assetRoot = pack => join(pack.dir, 'dist-java/META-INF/vertique-ui', pack.slug)
const litImport = id => id === 'lit' || id.startsWith('lit/')
const config = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile).config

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

// Browser modules cannot resolve bare npm names. Link the same emitted graph to
// sibling asset packs. Bind each Lit entry once, including lazy directive modules.
// A partial rebuild of core must still support every existing sibling JAR.
const runtime = new Map([
  ['runtime-lit', 'lit'],
  ['runtime-lit-async-directive', 'lit/async-directive.js'],
  ...['class-map', 'if-defined', 'live', 'repeat'].map(name =>
    ['runtime-lit-directives-' + name, 'lit/directives/' + name + '.js'])
])
function link(source, pack) {
  const prefix = pack === core ? './' : '../ui-core/'
  const nodes = parseAst(source).body.filter(node => node.source?.type === 'Literal')
  for (const { source: ref } of nodes.reverse()) {
    const id = ref.value
    if (id.startsWith('./')) continue
    let path
    if (id.startsWith('@vertique/')) {
      const [, slug, entry = 'index'] = id.split('/')
      if (!pack.pkg.dependencies?.['@vertique/' + slug] || !packages.get(slug)?.entries[entry]) {
        throw new Error('Undeclared package import: ' + id)
      }
      path = '../' + slug + '/' + entry + '.js'
    } else if (litImport(id)) {
      const file = 'runtime-' + id.replace(/\.js$/, '').replaceAll('/', '-')
      if (runtime.get(file) !== id) throw new Error('Declare the shared runtime entry for ' + id)
      path = prefix + file + '.js'
    } else {
      throw new Error('Unlinked external module: ' + id)
    }
    source = source.slice(0, ref.start) + JSON.stringify(path) + source.slice(ref.end)
  }
  return source
}

async function buildPackage(pack) {
  const { dir, entries, slug, pkg } = pack
  if (pkg.version !== core.pkg.version) throw new Error('Mixed release: ' + slug)
  const dist = join(dir, 'dist')
  const target = assetRoot(pack)
  await Promise.all([dist, target].map(path => rm(path, { force: true, recursive: true })))
  await library(dir, entries, dist, id => litImport(id) || id.startsWith('@vertique/'))
  const program = declarations(pack)
  if (pack.npmOnly) return
  await mkdir(target, { recursive: true })
  await writeElements(pack, program)
  if (slug === 'ui-design') {
    // Opt in on a container. Native controls and application content can use the same tokens
    // as shadow roots without installing a reset or affecting the rest of the document.
    const css = `:where(.vq-design) {
  color-scheme: light dark;
  ${tokenDeclarations()}
  color: var(--vq-ink);
  background: var(--vq-bg);
  font-family: var(--vq-font);
}
:where(.vq-design[data-theme="light"]) { color-scheme: light; }
:where(.vq-design[data-theme="dark"]) { color-scheme: dark; }
`
    await Promise.all([dist, target].map(dir => writeFile(join(dir, 'theme.css'), css)))
  }
  for (const name of await readdir(dist)) {
    if (!name.endsWith('.js')) continue
    const code = await readFile(join(dist, name), 'utf8')
    await writeFile(join(target, name), link(code, pack))
  }
}

async function manifest(pack) {
  const dir = assetRoot(pack)
  const lines = ['format=1', 'name=' + pack.slug, 'version=' + pack.pkg.version,
    'coreMajor=' + core.pkg.version.split('.')[0]]
  const requires = Object.keys(pack.pkg.dependencies ?? {}).filter(id => id.startsWith('@vertique/')).map(id => id.split('/')[1])
  if (requires.length) lines.push('requires=' + requires.join(','))
  for (const file of (await readdir(dir)).sort()) {
    if (!(pack.slug === 'ui-design' && file === 'theme.css') && !/^[\w.-]+\.js$/.test(file)) throw new Error('Unexpected asset: ' + file)
    const bytes = await readFile(join(dir, file))
    lines.push('sha256.' + file + '=' + createHash('sha256').update(bytes).digest('hex'))
  }
  await writeFile(join(dir, 'manifest.properties'), lines.join('\n') + '\n')
  console.log(relative(root, dir), lines.length - 4, 'assets')
}

const selected = new Set([core])
function select(pack) {
  for (const id of Object.keys(pack.pkg.dependencies ?? {})) {
    if (id.startsWith('@vertique/')) select(packages.get(id.split('/')[1]))
  }
  selected.add(pack)
}
for (const name of process.argv.length > 2 ? process.argv.slice(2) : packages.keys()) {
  if (!packages.has(name)) throw new Error('Unknown package ' + name)
  select(packages.get(name))
}
for (const pack of selected) await buildPackage(pack)
if (runtime.size) {
  const entries = Object.fromEntries([...runtime].map(([file]) => [file, resolve(core.dir, file + '.js')]))
  const imports = new Map([...runtime].map(([file, id]) => [entries[file], id]))
  await library(core.dir, entries, assetRoot(core), [], [{
    name: 'shared-lit-runtime',
    resolveId: id => imports.has(id) ? id : null,
    load: id => imports.has(id) ? 'export * from ' + JSON.stringify(imports.get(id)) : null,
  }])
}
for (const pack of selected) if (!pack.npmOnly) await manifest(pack)
