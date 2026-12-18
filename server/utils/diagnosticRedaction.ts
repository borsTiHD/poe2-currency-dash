const MAX_ERROR_LENGTH = 300
const TEXT_KEYS = new Set(['error', 'lastError', 'skipped'])

/**
 * Makes stored scheduler error texts safe for the public server info page:
 * strips URL credentials, secret-like key/value pairs and query strings,
 * collapses whitespace and caps the length.
 */
export function redactErrorText(text: string): string {
  const redacted = text
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1***@')
    .replace(/\b(password|passwd|pwd|secret|token|api[_-]?key|authorization)(\s*[=:]\s*)("[^"]*"|'[^']*'|\S+)/gi, '$1$2***')
    .replace(/(https?:\/\/[^\s?#]+)\?[^\s#]*/gi, '$1?…')
    .replace(/\s+/g, ' ')
    .trim()
  return redacted.length > MAX_ERROR_LENGTH ? `${redacted.slice(0, MAX_ERROR_LENGTH - 1)}…` : redacted
}

/** Returns a copy of the diagnostics payload with every error text redacted. */
export function redactDiagnosticErrors<T>(value: T): T {
  if (Array.isArray(value)) return value.map(item => redactDiagnosticErrors(item)) as T
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    out[key] = TEXT_KEYS.has(key) && typeof entry === 'string'
      ? redactErrorText(entry)
      : redactDiagnosticErrors(entry)
  }
  return out as T
}
