import { defineConfig, devices } from '@playwright/test'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Run from the workspace root, after `node tests/consumer.mjs` has built the host:
//   playwright test -c tests/playwright.config.ts
// Each specification starts its own host on a free port, so nothing is shared between tests.
const here = dirname(fileURLToPath(import.meta.url))
const browsers = (process.env['VERTIQUE_BROWSERS'] ?? 'chromium').split(',').map(name => name.trim())
const available = { chromium: devices['Desktop Chrome'], firefox: devices['Desktop Firefox'], webkit: devices['Desktop Safari'] } as const

export default defineConfig({
  testDir: here,
  testMatch: '*.spec.ts',
  outputDir: join(here, 'target/playwright'),
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  retries: 0,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: browsers.map(name => {
    if (!(name in available)) throw new Error('Unknown browser ' + name)
    return { name, use: { ...available[name as keyof typeof available] } }
  }),
})
