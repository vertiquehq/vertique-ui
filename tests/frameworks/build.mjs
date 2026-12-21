import { execFileSync } from 'node:child_process'
import { cp, symlink, writeFile } from 'node:fs/promises'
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

export async function buildFrameworks(fixture, target) {
  // Resolve all Vertique imports from the same extracted tarballs as the baseline consumer.
  const root = join(fixture, 'frameworks')
  await cp(join(import.meta.dirname, 'src'), root, { recursive: true })
  const deps = join(import.meta.dirname, 'node_modules')
  await symlink(deps, join(root, 'node_modules'), 'dir')
  for (const [command, project] of [['tsc', 'tsconfig.json'], ['ngc', 'angular.json']]) {
    execFileSync(join(deps, '.bin', command), ['-p', project], { cwd: root, stdio: 'inherit' })
  }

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
