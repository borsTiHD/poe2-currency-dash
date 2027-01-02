const VERSION_PATTERN = /^v?(\d+)\.(\d+)\.(\d+)$/

/** `0.29.0` and `v0.29.0` -> `[0, 29, 0]`; null for anything else, also for pre-releases. */
export function parseVersion(value: unknown): [number, number, number] | null {
  const match = typeof value === 'string' ? VERSION_PATTERN.exec(value.trim()) : null
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/** False when one of the two versions cannot be read, so nobody is told to update by mistake. */
export function isNewerVersion(candidate: unknown, current: unknown): boolean {
  const [next, running] = [parseVersion(candidate), parseVersion(current)]
  if (!next || !running) return false
  const index = next.findIndex((part, position) => part !== running[position])
  return index >= 0 && next[index]! > running[index]!
}
