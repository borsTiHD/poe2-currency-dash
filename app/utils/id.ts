/** Random id for entries of this browser; `randomUUID` is missing on plain http pages (e.g. in a home network). */
export function createId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
