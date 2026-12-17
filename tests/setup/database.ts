import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import * as postgresSchema from '~~/server/database/postgres/schema'
import { databaseMigrationsFolder, setDatabaseFactory } from '~~/server/utils/db'

if (process.env.TEST_DATABASE === 'postgres') {
  setDatabaseFactory(async () => {
    const client = new PGlite()
    const db = drizzle({ client })
    await migrate(db, { migrationsFolder: databaseMigrationsFolder('postgres') })
    return {
      dialect: 'postgres',
      db,
      tables: postgresSchema,
      close: () => client.close()
    }
  })
}
