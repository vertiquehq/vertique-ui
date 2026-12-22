import { execFileSync, spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { transformAsync } from '@babel/core'
import linker from '@angular/compiler-cli/linker/babel'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import vue from '@vitejs/plugin-vue'
import { build } from 'vite'

// Angular libraries are partially compiled. Link them ahead of time so the browser needs no JIT.
const linkAngular = {
  name: 'link-angular',
  enforce: 'pre',
  async transform(code, id) {
    if (!id.includes('/@angular/') || !code.includes('ɵɵngDeclare')) return
    const result = await transformAsync(code, {
      filename: id, plugins: [linker], configFile: false, babelrc: false,
    })
    if (!result?.code) throw Error('Could not link ' + id)
    return result.code
  },
}

// A host that imports a framework entry has that framework installed beside the packed packages.
// Make the same true here, so the entry's own `import type ... from 'react'` resolves.
async function installFrameworkTypes(fixture, deps) {
  const modules = join(fixture, 'node_modules')
  await mkdir(join(modules, '@types'), { recursive: true })
  for (const name of ['react', 'vue', 'svelte', '@types/react']) {
    await symlink(await realpath(join(deps, name)), join(modules, name), 'dir')
  }
}

/** Run a checker that must fail. Returns its output so the caller can assert the diagnostics. */
function runExpectingFailure(binary, args, cwd) {
  const result = spawnSync(binary, args, { cwd, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status === 0) throw Error(binary + ' passed, but the negative fixture must fail:\n' + result.stdout)
  // Strip colour codes: the compilers decorate their output even when it is piped.
  return (result.stdout + result.stderr).replace(/\u001b\[[0-9;]*m/g, '')
}

/** Zero-based lines that follow an `expect-error:` comment in a fixture. */
function expectedErrorLines(source) {
  const lines = source.split('\n')
  return lines.flatMap((line, index) => line.startsWith('<!-- expect-error:') ? [index + 1] : [])
}

/**
 * svelte-check cannot suppress an error from a comment in markup, so the negative fixture is checked in
 * its own run. It must fail, on exactly the lines marked `expect-error:` and nowhere else.
 */
async function checkSvelteNegative(root, deps, file) {
  const folder = join(root, 'negative')
  const output = runExpectingFailure(join(deps, '.bin', 'svelte-check'),
    ['--workspace', 'negative', '--tsconfig', 'tsconfig.svelte.json', '--output', 'machine-verbose'], root)
  const reported = new Set()
  for (const line of output.split('\n')) {
    const match = /^\d+ (\{.*\})$/.exec(line)
    const diagnostic = match && JSON.parse(match[1])
    if (diagnostic?.type === 'ERROR') {
      if (diagnostic.filename !== file) throw Error('Unexpected diagnostic in ' + diagnostic.filename + ': ' + diagnostic.message)
      reported.add(diagnostic.start.line)
    }
  }
  const expected = expectedErrorLines(await readFile(join(folder, file), 'utf8'))
  const actual = [...reported].sort((a, b) => a - b)
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw Error('svelte-check reported errors on lines ' + actual + ' of ' + file + ', expected ' + expected + '\n' + output)
  }
}

/** The strict-template compiler must reject the template expressions that misuse a typed event. */
function checkAngularNegative(root, deps) {
  const output = runExpectingFailure(join(deps, '.bin', 'ngc'), ['-p', 'negative/angular.json'], root)
  for (const message of [
    /angular\.ts:12:\d+ - error TS2339: Property 'nope' does not exist on type 'FormDirtyDetail'/,
    /angular\.ts:13:\d+ - error TS2339: Property 'page' does not exist on type 'TablePageDetail'/,
  ]) {
    if (!message.test(output)) throw Error('ngc did not report ' + message + '\n' + output)
  }
  const count = (output.match(/error TS/g) ?? []).length
  if (count !== 2) throw Error('ngc reported ' + count + ' errors, expected 2\n' + output)
}

/** Compile the console's typed entries while its pack is still installed. */
export async function checkConsoleBindings(fixture) {
  const root = join(fixture, 'console-bindings')
  await cp(join(import.meta.dirname, 'console-bindings'), root, { recursive: true })
  const deps = join(import.meta.dirname, 'node_modules')
  await symlink(deps, join(root, 'node_modules'), 'dir')
  await installFrameworkTypes(fixture, deps)
  for (const [command, args] of [
    ['tsc', ['-p', 'tsconfig.json']],
    ['vue-tsc', ['-p', 'tsconfig.vue.json']],
    ['svelte-check', ['--workspace', '.', '--tsconfig', 'tsconfig.svelte.json', '--fail-on-warnings']],
  ]) execFileSync(join(deps, '.bin', command), args, { cwd: root, stdio: 'inherit' })
  await checkSvelteNegative(root, deps, 'Negative.svelte')
}

export async function buildFrameworks(fixture, target) {
  // Resolve all Vertique imports from the same extracted tarballs as the baseline consumer.
  const root = join(fixture, 'frameworks')
  await cp(join(import.meta.dirname, 'src'), root, { recursive: true })
  const deps = join(import.meta.dirname, 'node_modules')
  await symlink(deps, join(root, 'node_modules'), 'dir')
  await installFrameworkTypes(fixture, deps).catch(error => {
    if (error?.code !== 'EEXIST') throw error
  })
  for (const [command, project] of [['tsc', 'tsconfig.json'], ['ngc', 'angular.json'], ['vue-tsc', 'tsconfig.vue.json']]) {
    execFileSync(join(deps, '.bin', command), ['-p', project], { cwd: root, stdio: 'inherit' })
  }

  execFileSync(join(deps, '.bin', 'svelte-check'),
    ['--workspace', '.', '--tsconfig', 'tsconfig.svelte.json', '--fail-on-warnings', '--output', 'machine-verbose'],
    { cwd: root, stdio: 'inherit' })

  await cp(join(import.meta.dirname, 'negative'), join(root, 'negative'), { recursive: true })
  await checkSvelteNegative(root, deps, 'Negative.svelte')
  checkAngularNegative(root, deps)

  const hosts = {
    plain: 'plain.ts',
    react: 'react.tsx',
    vue: 'vue.ts',
    angular: 'compiled/angular.js',
    svelte: 'svelte.ts',
  }
  for (const [name, entry] of Object.entries(hosts)) {
    await writeFile(join(root, 'index.html'), `<!doctype html>
<html lang="en"><title>${name} standalone</title>
<body><main id="app"></main><script type="module" src="./${entry}"></script></body></html>`)
    await build({
      root, base: './', configFile: false, publicDir: false, logLevel: 'warn',
      plugins: [
        name === 'angular' && linkAngular,
        name === 'svelte' && svelte({ configFile: false }),
        name === 'vue' && vue({ template: { compilerOptions: { isCustomElement: tag => tag.startsWith('vertique-') } } }),
      ],
      build: { target: 'es2022', outDir: join(target, name), emptyOutDir: true, assetsInlineLimit: 0 },
    })
  }
}
