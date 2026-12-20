import { describe, expect, it } from 'vitest'
import type { DatabaseSizeInfo } from '~~/shared/types/poe'
import { databaseSizeLevel, projectSnapshotBytes, rateDatabaseSize } from '~~/shared/utils/databaseSizeRating'

const MIB = 1024 ** 2
const GIB = 1024 ** 3
const DAY = 86_400_000
const HOUR = 3_600_000

function size(overrides: Partial<DatabaseSizeInfo> = {}): DatabaseSizeInfo {
  return { totalBytes: 100 * MIB, walBytes: 4 * MIB, freeBytes: 0, tables: [], snapshotCount: 10, projectedBytes: null, retentionDays: 125, ...overrides }
}

describe('databaseSizeLevel', () => {
  it('uses stricter thresholds for SQLite than for PostgreSQL', () => {
    expect(databaseSizeLevel('sqlite', 500 * MIB)).toBe('good')
    expect(databaseSizeLevel('sqlite', 1 * GIB)).toBe('moderate')
    expect(databaseSizeLevel('sqlite', 5 * GIB)).toBe('high')
    expect(databaseSizeLevel('postgres', 5 * GIB)).toBe('good')
    expect(databaseSizeLevel('postgres', 10 * GIB)).toBe('moderate')
    expect(databaseSizeLevel('postgres', 50 * GIB)).toBe('high')
  })
})

describe('rateDatabaseSize', () => {
  it('rates the current size and only reports a projection with real growth', () => {
    expect(rateDatabaseSize('sqlite', size({ projectedBytes: 105 * MIB }))).toEqual({ level: 'good', projectedBytes: null, projectedLevel: null, walHint: false, vacuumHint: false })
    expect(rateDatabaseSize('sqlite', size({ projectedBytes: 2 * GIB }))).toMatchObject({ level: 'good', projectedBytes: 2 * GIB, projectedLevel: 'moderate' })
  })

  it('flags a large WAL file and a large reclaimable share', () => {
    expect(rateDatabaseSize('sqlite', size({ walBytes: 64 * MIB })).walHint).toBe(true)
    expect(rateDatabaseSize('sqlite', size({ totalBytes: 1000 * MIB, freeBytes: 100 * MIB })).vacuumHint).toBe(false)
    expect(rateDatabaseSize('sqlite', size({ totalBytes: 300 * MIB, freeBytes: 100 * MIB })).vacuumHint).toBe(true)
    expect(rateDatabaseSize('postgres', size({ walBytes: null, freeBytes: null }))).toMatchObject({ walHint: false, vacuumHint: false })
  })
})

describe('projectSnapshotBytes', () => {
  const now = Date.UTC(2026, 11, 20)

  it('extrapolates each group to the retention window', () => {
    const projected = projectSnapshotBytes({
      snapshotBytes: 100,
      groups: [
        { count: 240, oldest: now - 10 * DAY + HOUR },
        { count: 3000, oldest: now - 125 * DAY }
      ],
      now,
      retentionMs: 125 * DAY,
      intervalMs: HOUR
    })
    expect(projected).toBeCloseTo(100 * (3000 + 3000) / 3240)
  })

  it('keeps pairs that are not recorded at their current size', () => {
    const projected = projectSnapshotBytes({
      snapshotBytes: 100,
      groups: [
        { count: 1, oldest: now, recorded: false },
        { count: 240, oldest: now - 10 * DAY + HOUR }
      ],
      now,
      retentionMs: 125 * DAY,
      intervalMs: HOUR
    })
    expect(projected).toBeCloseTo(100 * (1 + 3000) / 241)
  })

  it('returns null without snapshots or bytes', () => {
    expect(projectSnapshotBytes({ snapshotBytes: 100, groups: [], now, retentionMs: DAY, intervalMs: HOUR })).toBeNull()
    expect(projectSnapshotBytes({ snapshotBytes: 0, groups: [{ count: 1, oldest: now }], now, retentionMs: DAY, intervalMs: HOUR })).toBeNull()
  })
})
