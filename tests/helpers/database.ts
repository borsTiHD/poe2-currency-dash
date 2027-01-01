import { is, Table } from 'drizzle-orm'
import { useDb } from '~~/server/utils/db'

/** Empties all tables, so a test starts without the rows of the ones before. */
export async function clearDatabase(): Promise<void> {
  const { db, tables } = await useDb()
  for (const table of Object.values(tables)) if (is(table, Table)) await db.delete(table)
}
