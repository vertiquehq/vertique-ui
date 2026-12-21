import { existsSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { StorybookConfig } from '@storybook/web-components-vite'

const here = dirname(fileURLToPath(import.meta.url))
const packages = resolve(here, '../../packages')

// Each built package ships a Custom Elements Manifest next to its dist. Use the ones that exist, so the
// API tables on every element page are generated from the same build the consumers install.
const manifests = ['console', 'forms', 'table']
  .map(name => resolve(packages, `vertique-ui-${name}`, 'dist', 'custom-elements.json'))
  .filter(path => existsSync(path))
  .map(path => relative(process.cwd(), path))

const config: StorybookConfig = {
  stories: ['../docs/**/*.mdx', '../stories/**/*.stories.ts'],
  addons: ['@storybook/addon-docs', '@storybook/addon-a11y'],
  framework: {
    name: '@storybook/web-components-vite',
    options: manifests.length > 0 ? { customElementsManifest: manifests } : {}
  },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true, enableCrashReports: false },
  // The catalogue serves its own files only: no remote fonts, scripts or styles. Keep light-dark() as
  // written (a lower CSS target would rewrite it and break regions that set their own colour scheme).
  viteFinal: config => ({
    ...config,
    build: { ...config.build, target: 'es2022', cssTarget: ['chrome123', 'firefox120', 'safari17.5'] }
  })
}

export default config
