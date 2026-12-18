/**
 * Next occurrence of a fixed-interval schedule at or after `now`, starting
 * from a known run time. Lets countdowns roll over without refetching.
 */
export function nextOccurrence(nextAt: number, intervalMs: number, now: number): number {
  if (!Number.isFinite(nextAt)) return nextAt
  if (!(intervalMs > 0) || nextAt > now) return nextAt
  const skipped = Math.floor((now - nextAt) / intervalMs) + 1
  return nextAt + skipped * intervalMs
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** Formats a remaining duration as `m:ss`, `h:mm:ss` or `d h:mm:ss`. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const days = Math.floor(total / 86_400)
  const hours = Math.floor((total % 86_400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (days > 0) return `${days}d ${hours}:${pad(minutes)}:${pad(seconds)}`
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`
  return `${minutes}:${pad(seconds)}`
}
