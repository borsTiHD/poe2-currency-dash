import type { HistoryApiResponse } from '~~/shared/types/poe'
import { snapshotBucket } from '~~/shared/types/constants'

export const HISTORY_CACHE_TTL_MS = 10 * 60_000
export const HISTORY_CACHE_MAX_ENTRIES = 200
export const HISTORY_CACHE_MAX_POINTS = 450_000
/** Prices and volumes of about 25 items over 125 days of hourly snapshots. */
export const HISTORY_CACHE_MAX_ENTRY_POINTS = 150_000

interface CacheEntry {
  version: number
  storedAt: number
  points: number
  response: HistoryApiResponse
}

const entries = new Map<string, CacheEntry>()
const versions = new Map<string, number>()
let totalPoints = 0

function pairKey(league: string, type: string): string {
  return JSON.stringify([league, type])
}

/** Marks every cached history of a league/category as outdated (called for each stored snapshot). */
export function bumpHistoryVersion(league: string, type: string): void {
  const key = pairKey(league, type)
  versions.set(key, (versions.get(key) ?? 0) + 1)
}

export function readHistoryVersion(league: string, type: string): number {
  return versions.get(pairKey(league, type)) ?? 0
}

/** Snapshots sit on interval bucket starts, so moving `since` up to the next bucket start reads the same rows and lets requests within one bucket share a cache entry. */
export function alignHistorySince(since: number, bucketMs: number): number {
  const start = snapshotBucket(since, bucketMs)
  return start === since ? since : start + bucketMs
}

export function historyCacheKey(parts: {
  league: string
  type: string
  target: string
  ids: string[]
  since?: number
  metaOnly: boolean
  resolution: string | number
  intervalMinutes: number
}): string {
  return JSON.stringify([
    parts.league,
    parts.type,
    parts.target,
    [...parts.ids].sort(),
    parts.since ?? null,
    parts.metaOnly,
    parts.resolution,
    parts.intervalMinutes
  ])
}

export function countHistoryPoints(response: HistoryApiResponse): number {
  let count = 0
  for (const series of Object.values(response.points)) count += series.length
  for (const series of Object.values(response.volumes ?? {})) count += series.length
  return count
}

function remove(key: string) {
  const entry = entries.get(key)
  if (!entry) return
  totalPoints -= entry.points
  entries.delete(key)
}

export function readCachedHistory(key: string, version: number, now = Date.now()): HistoryApiResponse | null {
  const entry = entries.get(key)
  if (!entry) return null
  if (entry.version !== version || now - entry.storedAt > HISTORY_CACHE_TTL_MS) {
    remove(key)
    return null
  }
  entries.delete(key)
  entries.set(key, entry)
  return entry.response
}

export function storeCachedHistory(key: string, version: number, response: HistoryApiResponse, now = Date.now()): void {
  const points = countHistoryPoints(response)
  remove(key)
  if (points > HISTORY_CACHE_MAX_ENTRY_POINTS) return
  entries.set(key, { version, storedAt: now, points, response })
  totalPoints += points
  for (const oldest of entries.keys()) {
    if (entries.size <= HISTORY_CACHE_MAX_ENTRIES && totalPoints <= HISTORY_CACHE_MAX_POINTS) break
    remove(oldest)
  }
}

export function historyCacheSize(): { entries: number, points: number } {
  return { entries: entries.size, points: totalPoints }
}

export function clearHistoryCache(): void {
  entries.clear()
  totalPoints = 0
}
