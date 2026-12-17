import { and, asc, count, eq, gt, lte } from 'drizzle-orm'
import type { SchedulerRetryQueueItem } from '~~/shared/types/poe'
import { useDb, type DatabaseTables } from '~~/server/utils/db'

export const MAX_RETRY_QUEUE_ENTRIES = 100
export const MAX_RETRY_ATTEMPTS = 4
export const RETRY_BASE_DELAY_MS = 15_000
export const RETRY_RATE_LIMIT_DELAY_MS = 60_000
export const RETRY_MAX_DELAY_MS = 5 * 60_000

function extractRetryAfterMs(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined
  const candidate = error as { retryAfterMs?: unknown, data?: { retryAfterMs?: unknown } }
  const value = candidate.retryAfterMs ?? candidate.data?.retryAfterMs
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined
}

function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { statusCode?: unknown, status?: unknown }
  return candidate.statusCode === 429 || candidate.status === 429
}

export function computeRetryDelayMs(attempts: number, error: unknown): number {
  const explicit = extractRetryAfterMs(error)
  if (explicit !== undefined) return Math.max(1000, Math.ceil(explicit))
  const exponent = Math.max(0, Math.min(6, Math.floor(attempts) - 1))
  if (isRateLimitError(error)) {
    return Math.min(RETRY_MAX_DELAY_MS, Math.max(RETRY_RATE_LIMIT_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** exponent))
  }
  return Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_DELAY_MS * 2 ** exponent)
}

type RetryRow = DatabaseTables['schedulerRetryQueue']['$inferSelect']

function toRetryItem(row: RetryRow): SchedulerRetryQueueItem {
  return {
    task: row.task,
    league: row.league,
    queryKey: row.queryKey,
    attempts: Number(row.attempts),
    firstFailedAt: Number(row.firstFailedAt),
    lastAttemptAt: Number(row.lastAttemptAt),
    nextRetryAt: Number(row.nextRetryAt),
    expiresAt: Number(row.expiresAt),
    lastError: row.lastError
  }
}

export async function pruneExpiredSchedulerRetries(task: string, now = Date.now()): Promise<void> {
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  await db
    .delete(schedulerRetryQueue)
    .where(and(eq(schedulerRetryQueue.task, task), lte(schedulerRetryQueue.expiresAt, now)))
}

async function removeRetryRow(task: string, league: string, queryKey: string): Promise<void> {
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  await db
    .delete(schedulerRetryQueue)
    .where(and(
      eq(schedulerRetryQueue.task, task),
      eq(schedulerRetryQueue.league, league),
      eq(schedulerRetryQueue.queryKey, queryKey)
    ))
}

export async function removeSchedulerRetry(task: string, league: string, queryKey: string): Promise<void> {
  await removeRetryRow(task, league, queryKey)
}

async function trimQueue(task: string, key: { league: string, queryKey: string }): Promise<void> {
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  const existing = await db
    .select({ league: schedulerRetryQueue.league, queryKey: schedulerRetryQueue.queryKey })
    .from(schedulerRetryQueue)
    .where(and(
      eq(schedulerRetryQueue.task, task),
      eq(schedulerRetryQueue.league, key.league),
      eq(schedulerRetryQueue.queryKey, key.queryKey)
    ))
    .limit(1)
  if (existing.length) return

  const [row] = await db
    .select({ count: count() })
    .from(schedulerRetryQueue)
    .where(eq(schedulerRetryQueue.task, task))
  if (Number(row?.count ?? 0) < MAX_RETRY_QUEUE_ENTRIES) return

  const [oldest] = await db
    .select({ league: schedulerRetryQueue.league, queryKey: schedulerRetryQueue.queryKey })
    .from(schedulerRetryQueue)
    .where(eq(schedulerRetryQueue.task, task))
    .orderBy(asc(schedulerRetryQueue.firstFailedAt))
    .limit(1)
  if (oldest) await removeRetryRow(task, oldest.league, oldest.queryKey)
}

interface EnqueueInput {
  task: string
  league: string
  queryKey: string
  error: unknown
  errorMessage: string
  expiresAt: number
  now?: number
}

export async function enqueueSchedulerRetry(input: EnqueueInput): Promise<{
  queued: boolean
  attempts: number
  nextRetryAt: number | null
  expiresAt: number
}> {
  const now = input.now ?? Date.now()
  await pruneExpiredSchedulerRetries(input.task, now)
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  const [existing] = await db
    .select()
    .from(schedulerRetryQueue)
    .where(and(
      eq(schedulerRetryQueue.task, input.task),
      eq(schedulerRetryQueue.league, input.league),
      eq(schedulerRetryQueue.queryKey, input.queryKey)
    ))
    .limit(1)

  const attempts = (existing ? Number(existing.attempts) : 0) + 1
  const nextRetryAt = now + computeRetryDelayMs(attempts, input.error)
  if (attempts >= MAX_RETRY_ATTEMPTS || nextRetryAt >= input.expiresAt) {
    if (existing) await removeRetryRow(input.task, input.league, input.queryKey)
    return { queued: false, attempts, nextRetryAt: null, expiresAt: input.expiresAt }
  }

  await trimQueue(input.task, { league: input.league, queryKey: input.queryKey })
  const values = {
    task: input.task,
    league: input.league,
    queryKey: input.queryKey,
    attempts,
    firstFailedAt: existing ? Number(existing.firstFailedAt) : now,
    lastAttemptAt: now,
    nextRetryAt,
    expiresAt: input.expiresAt,
    lastError: input.errorMessage
  }
  await db
    .insert(schedulerRetryQueue)
    .values(values)
    .onConflictDoUpdate({
      target: [schedulerRetryQueue.task, schedulerRetryQueue.league, schedulerRetryQueue.queryKey],
      set: {
        attempts: values.attempts,
        lastAttemptAt: values.lastAttemptAt,
        nextRetryAt: values.nextRetryAt,
        expiresAt: values.expiresAt,
        lastError: values.lastError
      }
    })
  return { queued: true, attempts, nextRetryAt, expiresAt: input.expiresAt }
}

export async function rescheduleSchedulerRetry(
  item: SchedulerRetryQueueItem,
  error: unknown,
  errorMessage: string,
  now = Date.now()
): Promise<{ queued: boolean, attempts: number, nextRetryAt: number | null, expiresAt: number }> {
  const attempts = item.attempts + 1
  const nextRetryAt = now + computeRetryDelayMs(attempts, error)
  if (attempts >= MAX_RETRY_ATTEMPTS || nextRetryAt >= item.expiresAt) {
    await removeRetryRow(item.task, item.league, item.queryKey)
    return { queued: false, attempts, nextRetryAt: null, expiresAt: item.expiresAt }
  }
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  await db
    .update(schedulerRetryQueue)
    .set({ attempts, lastAttemptAt: now, nextRetryAt, lastError: errorMessage })
    .where(and(
      eq(schedulerRetryQueue.task, item.task),
      eq(schedulerRetryQueue.league, item.league),
      eq(schedulerRetryQueue.queryKey, item.queryKey)
    ))
  return { queued: true, attempts, nextRetryAt, expiresAt: item.expiresAt }
}

export async function readDueSchedulerRetries(task: string, now = Date.now()): Promise<SchedulerRetryQueueItem[]> {
  await pruneExpiredSchedulerRetries(task, now)
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  const rows = await db
    .select()
    .from(schedulerRetryQueue)
    .where(and(
      eq(schedulerRetryQueue.task, task),
      lte(schedulerRetryQueue.nextRetryAt, now),
      gt(schedulerRetryQueue.expiresAt, now)
    ))
    .orderBy(asc(schedulerRetryQueue.nextRetryAt))
  return rows.map(toRetryItem)
}

export async function listSchedulerRetries(task: string, now = Date.now()): Promise<SchedulerRetryQueueItem[]> {
  await pruneExpiredSchedulerRetries(task, now)
  const { db, tables: { schedulerRetryQueue } } = await useDb()
  const rows = await db
    .select()
    .from(schedulerRetryQueue)
    .where(and(eq(schedulerRetryQueue.task, task), gt(schedulerRetryQueue.expiresAt, now)))
    .orderBy(asc(schedulerRetryQueue.nextRetryAt))
  return rows.map(toRetryItem)
}
