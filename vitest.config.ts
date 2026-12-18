import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))
const appDir = fileURLToPath(new URL('./app', import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^~~\//, replacement: `${root}/` },
      { find: /^@@\//, replacement: `${root}/` },
      { find: /^~\//, replacement: `${appDir}/` },
      { find: /^@\//, replacement: `${appDir}/` }
    ]
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup/database.ts'],
    clearMocks: true,
    restoreMocks: true,
    projects: [
      { extends: true, test: { name: 'sqlite' } },
      { extends: true, test: { name: 'postgres', env: { TEST_DATABASE: 'postgres' }, testTimeout: 30_000, hookTimeout: 30_000 } }
    ],
    coverage: {
      provider: 'v8',
      include: ['app/**/*.ts', 'server/**/*.ts', 'shared/**/*.ts'],
      exclude: ['server/database/*/migrations/**'],
      reporter: ['text', 'html', 'json-summary'],
      reportsDirectory: 'coverage'
    }
  }
})
