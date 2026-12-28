import { existsSync } from 'node:fs'
import { relative, resolve } from 'node:path'

/** Package roots and story globs belong to the catalogue that assembles the views. */
export function catalogueConfig(packages, stories) {
  const manifests = packages.map(dir => resolve(dir, 'dist/custom-elements.json'))
    .filter(path => existsSync(path)).map(path => relative(process.cwd(), path))
  return {
    stories,
    addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
    framework: {
      name: '@storybook/web-components-vite',
      options: manifests.length ? { customElementsManifest: manifests } : {},
    },
    core: { disableTelemetry: true, disableWhatsNewNotifications: true, enableCrashReports: false },
    // Preserve light-dark() so a nested region can override the page colour scheme.
    viteFinal: config => ({
      ...config,
      build: { ...config.build, target: 'es2022', cssTarget: ['chrome123', 'firefox120', 'safari17.5'] },
    }),
  }
}

export const isVertiqueElement = tag => tag.startsWith('vertique-')

// Use the host's compiler and linker. No framework is installed with the builder.
export function angularLinker(transformAsync, linker) {
  return {
    name: 'link-angular',
    enforce: 'pre',
    async transform(code, id) {
      if (!/[\\/]@angular[\\/]/.test(id) || !code.includes('ɵɵngDeclare')) return
      const result = await transformAsync(code, {
        filename: id, plugins: [linker], configFile: false, babelrc: false,
      })
      if (!result?.code) throw Error('Could not link ' + id)
      return result.code
    },
  }
}
