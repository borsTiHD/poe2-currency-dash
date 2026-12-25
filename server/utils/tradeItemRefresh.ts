/**
 * Tracked items that get their price right away instead of with the next run, because they were added, switched on
 * or got another search. In memory: after a restart the startup run fetches everything without a current price.
 */
const waiting = new Set<string>()
const running = new Set<string>()
let queueRun: (() => void) | null = null
let queued = false

/** Set by the trade scheduler, which runs one task at a time; null while trade is off or the server stops. */
export function setTrackedItemRefreshQueue(queue: (() => void) | null): void {
  queueRun = queue
  if (queue) return
  waiting.clear()
  queued = false
}

/** Several requests before the run starts share it. */
export function requestTrackedItemRefresh(id: string): void {
  if (!queueRun) return
  waiting.add(id)
  if (queued) return
  queued = true
  queueRun()
}

/** Called by the scheduler when it is the turn of the refresh run. */
export async function runTrackedItemRefresh(fetchPrices: (ids: string[]) => Promise<unknown>): Promise<void> {
  const ids = Array.from(waiting)
  waiting.clear()
  queued = false
  if (!ids.length) return
  for (const id of ids) running.add(id)
  try {
    await fetchPrices(ids)
  } finally {
    running.clear()
  }
}

export function readRefreshingTrackedItems(): string[] {
  return Array.from(new Set([...running, ...waiting]))
}
