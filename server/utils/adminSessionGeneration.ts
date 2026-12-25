import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { useDb } from '~~/server/utils/db'

const META_KEY = 'admin_session_generation'

/**
 * Admin sessions only live in cookies. Each one carries the generation it was created in, and only the current
 * generation is accepted. An id instead of a point in time: a changed server clock can neither keep an old session
 * alive nor lock everyone out. Empty until all sessions were ended for the first time.
 */
export async function readSessionGeneration(): Promise<string> {
  const { db, tables: { appMeta } } = await useDb()
  const [row] = await db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, META_KEY)).limit(1)
  return row?.value ?? ''
}

/** Ends every admin session, including copied cookies. */
export async function startNewSessionGeneration(): Promise<void> {
  const { db, tables: { appMeta } } = await useDb()
  const value = randomUUID()
  await db.insert(appMeta).values({ key: META_KEY, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } })
}
