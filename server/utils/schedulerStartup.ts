import { snapshotBucket, snapshotBucketMs } from '~~/shared/types/constants'

export function isTimestampInCurrentInterval(
  timestamp: number | undefined,
  now: number,
  intervalMinutes: number
): boolean {
  if (timestamp === undefined || !Number.isFinite(timestamp)) return false
  const bucketMs = snapshotBucketMs(intervalMinutes)
  return snapshotBucket(timestamp, bucketMs) >= snapshotBucket(now, bucketMs)
}
