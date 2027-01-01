import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const root = fileURLToPath(new URL('.', import.meta.url))
const appDir = fileURLToPath(new URL('./app', import.meta.url))

/**
 * Tests with a database run on both dialects. All of them use `useTempDatabase` or the helper for PostgreSQL:
 * `tests/setup/guards.ts` keeps every other way to a database closed.
 */
const databaseTests = readdirSync(`${root}/tests`)
  .filter(file => file.endsWith('.test.ts') && /\b(?:useTempDatabase|openTestPostgres)\(/.test(readFileSync(`${root}/tests/${file}`, 'utf8')))
  .map(file => `tests/${file}`)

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
    setupFiles: ['tests/setup/guards.ts'],
    clearMocks: true,
    restoreMocks: true,
    projects: [
      { extends: true, test: { name: 'sqlite', include: ['tests/**/*.test.ts'] } },
      {
        extends: true,
        test: {
          name: 'postgres',
          include: databaseTests,
          globalSetup: ['tests/setup/postgresTemplate.ts'],
          setupFiles: ['tests/setup/postgres.ts'],
          env: { TEST_DATABASE: 'postgres' },
          testTimeout: 30_000,
          hookTimeout: 30_000
        }
      }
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
