import { resolve } from 'node:path'
import { catalogueConfig } from '@vertique/ui-build/authoring'
import type { StorybookConfig } from '@storybook/web-components-vite'

export default catalogueConfig(
  ['console', 'forms', 'table', 'time'].map(name => resolve(import.meta.dirname, '../../packages', `vertique-ui-${name}`)),
  ['../docs/**/*.mdx', '../stories/**/*.stories.ts']
) satisfies StorybookConfig
