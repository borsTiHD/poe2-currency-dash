import { bigint, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text } from 'drizzle-orm/pg-core'
import type { SchedulerRunDetails, SchedulerRunStatus, SnapshotSource } from '../../../shared/types/poe'

export const snapshots = pgTable('snapshots', {
  league: text('league').notNull(),
  type: text('type').notNull(),
  t: bigint('t', { mode: 'number' }).notNull(),
  rates: jsonb('rates').$type<Record<string, number>>().notNull(),
  volumes: jsonb('volumes').$type<Record<string, number>>(),
  source: text('source').$type<SnapshotSource>()
}, table => [
  primaryKey({ columns: [table.league, table.type, table.t] })
])

export const trackedItemQuotes = pgTable('tracked_item_quotes', {
  league: text('league').notNull(),
  profileId: text('profile_id').notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
  price: doublePrecision('price').notNull(),
  listingCount: integer('listing_count'),
  sampleCount: integer('sample_count'),
  totalMatches: integer('total_matches'),
  icon: text('icon')
}, table => [
  primaryKey({ columns: [table.league, table.profileId] })
])

export const schedulerDiagnostics = pgTable('scheduler_diagnostics', {
  task: text('task').primaryKey(),
  startedAt: bigint('started_at', { mode: 'number' }).notNull(),
  finishedAt: bigint('finished_at', { mode: 'number' }).notNull(),
  status: text('status').$type<SchedulerRunStatus>().notNull(),
  details: jsonb('details').$type<SchedulerRunDetails>().notNull()
})

export const schedulerRetryQueue = pgTable('scheduler_retry_queue', {
  task: text('task').notNull(),
  league: text('league').notNull(),
  queryKey: text('query_key').notNull(),
  attempts: integer('attempts').notNull(),
  firstFailedAt: bigint('first_failed_at', { mode: 'number' }).notNull(),
  lastAttemptAt: bigint('last_attempt_at', { mode: 'number' }).notNull(),
  nextRetryAt: bigint('next_retry_at', { mode: 'number' }).notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  lastError: text('last_error').notNull()
}, table => [
  primaryKey({ columns: [table.task, table.league, table.queryKey] }),
  index('idx_scheduler_retry_due').on(table.task, table.nextRetryAt)
])

export const schedulerTimeline = pgTable('scheduler_timeline', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  task: text('task').notNull(),
  runAt: bigint('run_at', { mode: 'number' }).notNull(),
  league: text('league').notNull(),
  queryKey: text('query_key').notNull(),
  ok: boolean('ok').notNull(),
  durationMs: integer('duration_ms'),
  points: integer('points'),
  attempts: integer('attempts'),
  retried: boolean('retried'),
  queued: boolean('queued'),
  error: text('error')
}, table => [
  index('idx_scheduler_timeline_item').on(table.task, table.league, table.queryKey, table.runAt),
  index('idx_scheduler_timeline_run').on(table.runAt)
])

export const appMeta = pgTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull()
})

export const alertState = pgTable('alert_state', {
  league: text('league').notNull(),
  ruleId: text('rule_id').notNull(),
  active: boolean('active').notNull(),
  lastValue: doublePrecision('last_value'),
  lastCheckedAt: bigint('last_checked_at', { mode: 'number' }).notNull(),
  lastTriggeredAt: bigint('last_triggered_at', { mode: 'number' }),
  lastDeliveredAt: bigint('last_delivered_at', { mode: 'number' }),
  lastError: text('last_error')
}, table => [
  primaryKey({ columns: [table.league, table.ruleId] })
])

export const itemCatalog = pgTable('item_catalog', {
  league: text('league').notNull(),
  type: text('type').notNull(),
  id: text('id').notNull(),
  name: text('name').notNull(),
  image: text('image'),
  category: text('category'),
  baseType: text('base_type'),
  listingCount: integer('listing_count'),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull()
}, table => [
  primaryKey({ columns: [table.league, table.type, table.id] })
])

export const gggExchangeItems = pgTable('ggg_exchange_items', {
  idx: integer('idx').primaryKey(),
  metadataId: text('metadata_id').notNull().unique()
})

export const gggExchangeHours = pgTable('ggg_exchange_hours', {
  league: text('league').notNull(),
  hour: bigint('hour', { mode: 'number' }).notNull(),
  pairCount: integer('pair_count').notNull(),
  pairBytes: integer('pair_bytes').notNull().default(0),
  pairs: jsonb('pairs').$type<number[][]>().notNull()
}, table => [
  primaryKey({ columns: [table.league, table.hour] })
])

export const gggExchangeItemDays = pgTable('ggg_exchange_item_days', {
  league: text('league').notNull(),
  day: bigint('day', { mode: 'number' }).notNull(),
  idx: integer('idx').notNull(),
  bytes: integer('bytes').notNull().default(0),
  partners: jsonb('partners').$type<number[][]>().notNull()
}, table => [
  primaryKey({ columns: [table.league, table.idx, table.day] })
])
