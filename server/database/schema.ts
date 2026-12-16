import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const snapshots = sqliteTable('snapshots', {
  league: text('league').notNull(),
  type: text('type').notNull(),
  t: integer('t').notNull(),
  rates: text('rates', { mode: 'json' }).$type<Record<string, number>>().notNull()
}, table => [
  primaryKey({ columns: [table.league, table.type, table.t] }),
  index('idx_snapshots_lookup').on(table.league, table.type, table.t)
])
