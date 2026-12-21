import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readPackages } from '@vertique/ui-build'

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const packages = readPackages(root, { scope: '@vertique', npmOnly: ['ui-testing'] })
