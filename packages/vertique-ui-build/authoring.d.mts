import type { Plugin, UserConfig } from 'vite'

export function catalogueConfig(packages: string[], stories: string[]): {
  stories: string[]
  addons: string[]
  framework: { name: '@storybook/web-components-vite', options: { customElementsManifest?: string[] } }
  core: { disableTelemetry: true, disableWhatsNewNotifications: true, enableCrashReports: false }
  viteFinal(config: UserConfig): UserConfig
}
export function isVertiqueElement(tag: string): boolean
export function angularLinker<T>(
  transformAsync: (code: string, options: { filename: string, plugins: T[], configFile: false, babelrc: false }) =>
    Promise<{ code?: string | null } | null>,
  linker: T
): Plugin
