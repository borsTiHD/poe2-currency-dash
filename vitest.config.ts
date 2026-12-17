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
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['app/**/*.ts', 'server/**/*.ts', 'shared/**/*.ts'],
      exclude: ['server/database/migrations/**'],
      reporter: ['text', 'html', 'json-summary'],
      reportsDirectory: 'coverage'
    }
  }
})
