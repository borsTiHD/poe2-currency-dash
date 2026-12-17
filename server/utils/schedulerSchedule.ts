import { snapshotBucketMs } from '~~/shared/types/constants'

export function nextIntervalStart(now: number, intervalMinutes: number): number {
  const intervalMs = snapshotBucketMs(intervalMinutes)
  return Math.floor(now / intervalMs) * intervalMs + intervalMs
}
