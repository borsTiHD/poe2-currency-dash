import { sql } from 'drizzle-orm'
import { customType, index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { SchedulerRunDetails, SchedulerRunStatus, SnapshotSource } from '../../../shared/types/poe'

const jsonbNumberMap = customType<{ data: Record<string, number>, driverData: string }>({
  dataType() {
    return 'text'
  },
  toDriver(value) {
    return sql`jsonb(${JSON.stringify(value)})`
  },
  fromDriver(value) {
    return (typeof value === 'string' ? JSON.parse(value) : value) as Record<string, number>
  }
})

export const snapshots = sqliteTable('snapshots', {
  league: text('league').notNull(),
  type: text('type').notNull(),
  t: integer('t').notNull(),
  rates: jsonbNumberMap('rates').notNull(),
  volumes: jsonbNumberMap('volumes'),
  source: text('source').$type<SnapshotSource>()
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
  totalMatches: integer('total_matches'),
  icon: text('icon')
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

export const schedulerRetryQueue = sqliteTable('scheduler_retry_queue', {
  task: text('task').notNull(),
  league: text('league').notNull(),
  queryKey: text('query_key').notNull(),
  attempts: integer('attempts').notNull(),
  firstFailedAt: integer('first_failed_at').notNull(),
  lastAttemptAt: integer('last_attempt_at').notNull(),
  nextRetryAt: integer('next_retry_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  lastError: text('last_error').notNull()
}, table => [
  primaryKey({ columns: [table.task, table.league, table.queryKey] }),
  index('idx_scheduler_retry_due').on(table.task, table.nextRetryAt)
])

export const schedulerTimeline = sqliteTable('scheduler_timeline', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  task: text('task').notNull(),
  runAt: integer('run_at').notNull(),
  league: text('league').notNull(),
  queryKey: text('query_key').notNull(),
  ok: integer('ok', { mode: 'boolean' }).notNull(),
  durationMs: integer('duration_ms'),
  points: integer('points'),
  attempts: integer('attempts'),
  retried: integer('retried', { mode: 'boolean' }),
  queued: integer('queued', { mode: 'boolean' }),
  error: text('error')
}, table => [
  index('idx_scheduler_timeline_item').on(table.task, table.league, table.queryKey, table.runAt),
  index('idx_scheduler_timeline_run').on(table.runAt)
])

export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
})

export const alertState = sqliteTable('alert_state', {
  league: text('league').notNull(),
  ruleId: text('rule_id').notNull(),
  active: integer('active', { mode: 'boolean' }).notNull(),
  lastValue: real('last_value'),
  lastCheckedAt: integer('last_checked_at').notNull(),
  lastTriggeredAt: integer('last_triggered_at'),
  lastDeliveredAt: integer('last_delivered_at'),
  lastError: text('last_error')
}, table => [
  primaryKey({ columns: [table.league, table.ruleId] })
])

export const itemCatalog = sqliteTable('item_catalog', {
  league: text('league').notNull(),
  type: text('type').notNull(),
  id: text('id').notNull(),
  name: text('name').notNull(),
  image: text('image'),
  category: text('category'),
  baseType: text('base_type'),
  listingCount: integer('listing_count'),
  updatedAt: integer('updated_at').notNull()
}, table => [
  primaryKey({ columns: [table.league, table.type, table.id] })
])

export const gggExchangeItems = sqliteTable('ggg_exchange_items', {
  idx: integer('idx').primaryKey(),
  metadataId: text('metadata_id').notNull().unique()
})

export const gggExchangeHours = sqliteTable('ggg_exchange_hours', {
  league: text('league').notNull(),
  hour: integer('hour').notNull(),
  pairCount: integer('pair_count').notNull(),
  pairBytes: integer('pair_bytes').notNull().default(0),
  pairs: text('pairs', { mode: 'json' }).$type<number[][]>().notNull()
}, table => [
  primaryKey({ columns: [table.league, table.hour] })
])

export const gggExchangeItemDays = sqliteTable('ggg_exchange_item_days', {
  league: text('league').notNull(),
  day: integer('day').notNull(),
  idx: integer('idx').notNull(),
  bytes: integer('bytes').notNull().default(0),
  partners: text('partners', { mode: 'json' }).$type<number[][]>().notNull()
}, table => [
  primaryKey({ columns: [table.league, table.idx, table.day] })
])
