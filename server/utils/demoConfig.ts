export function resolveDemoEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().demo.enabled
  if (typeof raw === 'boolean') return raw
  if (typeof raw === 'string') {
    const value = raw.trim().toLowerCase()
    if (['false', '0', 'no', 'off'].includes(value)) return false
    if (['true', '1', 'yes', 'on'].includes(value)) return true
  }
  if (raw === 0) return false
  if (raw === 1) return true
  return true
}
