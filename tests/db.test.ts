import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { getTableColumns, getTableName, type Table } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import * as postgresSchema from '~~/server/database/postgres/schema'
import * as sqliteSchema from '~~/server/database/sqlite/schema'
import { databaseMigrationsFolder, readJsonKeys, resolveDatabaseConfig, useDb } from '~~/server/utils/db'
import { useTempDatabase } from './helpers/nitro'

const tempDb = useTempDatabase('db')

afterAll(() => tempDb.cleanup())

function describeSchema(schema: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(schema).map(([key, table]) => [
    key,
    {
      name: getTableName(table as Table),
      columns: Object.fromEntries(Object.entries(getTableColumns(table as Table)).map(([prop, column]) => [
        prop,
        { name: column.name, notNull: column.notNull, primary: column.primary }
      ]))
    }
  ]))
}

describe('database config', () => {
  it('defaults to the built-in SQLite database', () => {
    const config = resolveDatabaseConfig({})
    expect(config).toEqual({ dialect: 'sqlite', path: resolve(process.cwd(), '.data', 'snapshots.sqlite') })
  })

  it('uses NUXT_DATABASE_PATH for SQLite when no URL is set', () => {
    expect(resolveDatabaseConfig({ NUXT_DATABASE_PATH: 'tmp/custom.sqlite', NUXT_DATABASE_URL: '  ' })).toEqual({
      dialect: 'sqlite',
      path: resolve(process.cwd(), 'tmp/custom.sqlite')
    })
  })

  it('selects PostgreSQL from a postgres URL', () => {
    for (const url of ['postgres://user:pass@db:5432/poe2', 'postgresql://db/poe2?sslmode=require']) {
      expect(resolveDatabaseConfig({ NUXT_DATABASE_URL: url, NUXT_DATABASE_PATH: '/data/x.sqlite' })).toEqual({ dialect: 'postgres', url })
    }
  })

  it('rejects unsupported database URLs', () => {
    expect(() => resolveDatabaseConfig({ NUXT_DATABASE_URL: 'mysql://db/poe2' })).toThrow(/Unsupported POE2_DATABASE_URL/)
  })
})

describe('database schemas', () => {
  it('keeps SQLite and PostgreSQL tables and columns in sync', () => {
    expect(describeSchema(postgresSchema)).toEqual(describeSchema(sqliteSchema))
  })

  it('has migrations for every dialect', () => {
    for (const dialect of ['sqlite', 'postgres'] as const) {
      expect(readdirSync(databaseMigrationsFolder(dialect)).length).toBeGreaterThan(0)
    }
  })
})

describe('json key selection', () => {
  it('decodes SQLite json_extract results', () => {
    expect(readJsonKeys('sqlite', ['a'], 2)).toEqual({ a: 2 })
    expect(readJsonKeys('sqlite', ['a', 'b'], '[1,null]')).toEqual({ a: 1, b: null })
    expect(readJsonKeys('sqlite', ['a', 'b'], 'not json')).toEqual({ a: undefined, b: undefined })
  })

  it('decodes PostgreSQL jsonb objects', () => {
    expect(readJsonKeys('postgres', ['a', 'b'], { a: 1, c: 3 })).toEqual({ a: 1, b: undefined })
    expect(readJsonKeys('postgres', ['a'], '{"a":4}')).toEqual({ a: 4 })
    expect(readJsonKeys('postgres', ['a'], null)).toEqual({})
  })
})

describe('active test database', () => {
  it('uses the dialect selected for this test project', async () => {
    const { dialect } = await useDb()
    expect(dialect).toBe(process.env.TEST_DATABASE === 'postgres' ? 'postgres' : 'sqlite')
  })
})
