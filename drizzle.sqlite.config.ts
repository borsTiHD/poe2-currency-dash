import './scripts/env-alias.mjs'
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'sqlite',
  schema: './server/database/sqlite/schema.ts',
  out: './server/database/sqlite/migrations',
  dbCredentials: {
    url: process.env.NUXT_DATABASE_PATH || '.data/snapshots.sqlite'
  }
})
