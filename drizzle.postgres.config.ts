import './scripts/env-alias.mjs'
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './server/database/postgres/schema.ts',
  out: './server/database/postgres/migrations',
  dbCredentials: {
    url: process.env.NUXT_DATABASE_URL || 'postgres://poe2:poe2@localhost:5432/poe2'
  }
})
