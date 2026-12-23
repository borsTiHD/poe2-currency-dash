import { describe, expect, it } from 'vitest'
import type { SnapshotRecordingInfo } from '~~/shared/types/poe'
import { hasWeekCoverage, isRecordedLeague, isRecordedType, recordingStatus } from '~/utils/recording'

const info: SnapshotRecordingInfo = { leagues: ['Rise'], types: ['Currency', 'TrackedItems'], weekCovered: { Rise: ['Currency'] }, autoLeague: false, intervalMinutes: 60 }

describe('recordingStatus', () => {
  it('requires both the league and the category to be recorded', () => {
    expect(recordingStatus(info, 'Rise', 'Currency')).toBe('recorded')
    expect(recordingStatus(info, 'Rise', 'UniqueArmours')).toBe('notRecorded')
    expect(recordingStatus(info, 'Hardcore Rise', 'Currency')).toBe('notRecorded')
  })

  it('stays unknown without config or a resolved league', () => {
    expect(recordingStatus(undefined, 'Rise', 'Currency')).toBe('unknown')
    expect(recordingStatus({ ...info, leagues: null }, 'Rise', 'UniqueArmours')).toBe('unknown')
  })
})

describe('recorded league and category markers', () => {
  it('checks leagues and categories separately', () => {
    expect(isRecordedLeague(info, 'Rise')).toBe(true)
    expect(isRecordedLeague({ ...info, leagues: null }, 'Rise')).toBe(false)
    expect(isRecordedType(info, 'TrackedItems')).toBe(true)
    expect(isRecordedType(undefined, 'Currency')).toBe(false)
  })
})

describe('hasWeekCoverage', () => {
  it('needs the exact league and category', () => {
    expect(hasWeekCoverage(info, 'Rise', 'Currency')).toBe(true)
    expect(hasWeekCoverage(info, 'Rise', 'Runes')).toBe(false)
    expect(hasWeekCoverage(info, 'Standard', 'Currency')).toBe(false)
    expect(hasWeekCoverage(undefined, 'Rise', 'Currency')).toBe(false)
  })
})
