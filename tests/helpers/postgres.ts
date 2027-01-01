import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { inject } from 'vitest'
import * as postgresSchema from '~~/server/database/postgres/schema'
import type { DatabaseHandle } from '~~/server/utils/db'

/** New in-memory PostgreSQL database with the current schema (only in the Vitest project `postgres`). */
export async function openTestPostgres(): Promise<DatabaseHandle> {
  const client = new PGlite({ loadDataDir: new Blob([readFileSync(inject('postgresTemplate'))]) })
  await client.waitReady
  return { dialect: 'postgres', db: drizzle({ client }), tables: postgresSchema, close: () => client.close() }
}
