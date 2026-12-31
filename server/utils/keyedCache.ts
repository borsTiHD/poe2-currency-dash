export interface KeyedCacheState {
  /** What the value was calculated from, e.g. the newest stored hour; another version is calculated again. */
  version?: string | number
  now?: number
}

export interface KeyedCache<T> {
  read: (key: string, load: () => Promise<T | null>, state?: KeyedCacheState) => Promise<T | null>
  clear: () => void
}

interface Entry<T> {
  version: string | number | undefined
  at: number
  value: Promise<T | null>
}

/**
 * Keeps calculated values per key until their version changes or `ttlMs` passed, at most `max` of them. Requests that
 * come in during a calculation wait for the same one. Failures and `null` (nothing to calculate yet) are not kept.
 */
export function createKeyedCache<T>({ max, ttlMs = Infinity }: { max: number, ttlMs?: number }): KeyedCache<T> {
  const entries = new Map<string, Entry<T>>()

  return {
    read(key, load, { version, now = Date.now() } = {}) {
      const known = entries.get(key)
      if (known && known.version === version && now - known.at < ttlMs) return known.value
      const entry: Entry<T> = { version, at: now, value: load() }
      entries.delete(key)
      entries.set(key, entry)
      while (entries.size > max) entries.delete(entries.keys().next().value!)
      const drop = () => {
        if (entries.get(key) === entry) entries.delete(key)
      }
      entry.value.then(value => value === null && drop(), drop)
      return entry.value
    },
    clear: () => entries.clear()
  }
}
