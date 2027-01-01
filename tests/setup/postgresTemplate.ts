import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  interface ProvidedContext {
    postgresTemplate: string
  }
}

/** Creates and migrates one PostgreSQL database per run. The test files open copies of it, which takes a fraction of the time. */
export default async function setup(project: TestProject) {
  const dir = mkdtempSync(join(tmpdir(), 'poe2-postgres-template-'))
  const client = new PGlite()
  await migrate(drizzle({ client }), { migrationsFolder: join(import.meta.dirname, '../../server/database/postgres/migrations') })
  const template = join(dir, 'template.tar')
  writeFileSync(template, await (await client.dumpDataDir('none')).bytes())
  await client.close()
  project.provide('postgresTemplate', template)
  return () => rmSync(dir, { recursive: true, force: true })
}
