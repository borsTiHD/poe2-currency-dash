import type { DatabaseDialectName, DatabaseSizeInfo } from '~~/shared/types/poe'

export type DatabaseSizeLevel = 'good' | 'moderate' | 'high'

const MIB = 1024 ** 2
const GIB = 1024 ** 3

export const DATABASE_SIZE_THRESHOLDS: Record<DatabaseDialectName, { moderate: number, high: number }> = {
  sqlite: { moderate: 1 * GIB, high: 5 * GIB },
  postgres: { moderate: 10 * GIB, high: 50 * GIB }
}

export const DATABASE_WAL_HINT_BYTES = 64 * MIB
export const DATABASE_VACUUM_HINT_BYTES = 64 * MIB
export const DATABASE_VACUUM_HINT_SHARE = 0.2
export const DATABASE_PROJECTION_MIN_GROWTH = 1.1

export interface DatabaseSizeRating {
  level: DatabaseSizeLevel
  projectedBytes: number | null
  projectedLevel: DatabaseSizeLevel | null
  walHint: boolean
  vacuumHint: boolean
}

export function databaseSizeLevel(dialect: DatabaseDialectName, bytes: number): DatabaseSizeLevel {
  const thresholds = DATABASE_SIZE_THRESHOLDS[dialect]
  if (bytes >= thresholds.high) return 'high'
  if (bytes >= thresholds.moderate) return 'moderate'
  return 'good'
}

export function rateDatabaseSize(dialect: DatabaseDialectName, size: DatabaseSizeInfo): DatabaseSizeRating {
  const projected = size.projectedBytes !== null && size.projectedBytes >= size.totalBytes * DATABASE_PROJECTION_MIN_GROWTH
    ? size.projectedBytes
    : null
  const free = size.freeBytes ?? 0
  return {
    level: databaseSizeLevel(dialect, size.totalBytes),
    projectedBytes: projected,
    projectedLevel: projected === null ? null : databaseSizeLevel(dialect, projected),
    walHint: (size.walBytes ?? 0) >= DATABASE_WAL_HINT_BYTES,
    vacuumHint: free >= DATABASE_VACUUM_HINT_BYTES && free >= size.totalBytes * DATABASE_VACUUM_HINT_SHARE
  }
}

export interface SnapshotGroupStats {
  count: number
  oldest: number
  recorded?: boolean
}

/** Extrapolates each recorded league/category's own snapshot rate to the full retention window and scales the snapshot storage by the expected row growth; pairs that are not recorded keep their current size. */
export function projectSnapshotBytes(options: {
  snapshotBytes: number
  groups: SnapshotGroupStats[]
  now: number
  retentionMs: number
  intervalMs: number
}): number | null {
  const { snapshotBytes, groups, now, retentionMs, intervalMs } = options
  let current = 0
  let expected = 0
  for (const group of groups) {
    if (group.count <= 0) continue
    const coveredMs = Math.max(0, now - group.oldest) + intervalMs
    current += group.count
    expected += group.recorded === false || coveredMs >= retentionMs ? group.count : group.count * (retentionMs / coveredMs)
  }
  if (current === 0 || snapshotBytes <= 0) return null
  return snapshotBytes * (expected / current)
}
