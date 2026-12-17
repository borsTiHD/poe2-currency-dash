import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { SchedulerRunDetails, SchedulerRunStatus } from '../../shared/types/poe'

export const snapshots = sqliteTable('snapshots', {
  league: text('league').notNull(),
  type: text('type').notNull(),
  t: integer('t').notNull(),
  rates: text('rates', { mode: 'json' }).$type<Record<string, number>>().notNull(),
  volumes: text('volumes', { mode: 'json' }).$type<Record<string, number>>()
}, table => [
  primaryKey({ columns: [table.league, table.type, table.t] }),
  index('idx_snapshots_lookup').on(table.league, table.type, table.t)
])

export const trackedItemQuotes = sqliteTable('tracked_item_quotes', {
  league: text('league').notNull(),
  profileId: text('profile_id').notNull(),
  updatedAt: integer('updated_at').notNull(),
  price: real('price').notNull(),
  listingCount: integer('listing_count'),
  sampleCount: integer('sample_count'),
  totalMatches: integer('total_matches')
}, table => [
  primaryKey({ columns: [table.league, table.profileId] })
])

export const schedulerDiagnostics = sqliteTable('scheduler_diagnostics', {
  task: text('task').primaryKey(),
  startedAt: integer('started_at').notNull(),
  finishedAt: integer('finished_at').notNull(),
  status: text('status').$type<SchedulerRunStatus>().notNull(),
  details: text('details', { mode: 'json' }).$type<SchedulerRunDetails>().notNull()
})
