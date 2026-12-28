import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    include: ['packages/*/src/test/ts/**/*.test.ts'],
    restoreMocks: true,
    testTimeout: 10000,
  },
})
