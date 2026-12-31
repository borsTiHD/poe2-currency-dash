import { timingSafeEqual } from 'node:crypto'
import { parseBoolean } from '~~/server/utils/parseBoolean'

export function resolveMetricsEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().metrics?.enabled
  return parseBoolean(raw, false)
}

export function resolveMetricsToken(): string {
  const raw: unknown = useRuntimeConfig().metrics?.token
  return typeof raw === 'string' ? raw.trim() : ''
}

/** Constant-time check of `Authorization: Bearer <token>`; no token configured = open. */
export function isMetricsRequestAuthorized(authorization: string | undefined, token = resolveMetricsToken()): boolean {
  if (!token) return true
  const match = /^Bearer\s+(.+)$/i.exec(authorization?.trim() ?? '')
  if (!match) return false
  const given = Buffer.from(match[1]!.trim())
  const expected = Buffer.from(token)
  return given.length === expected.length && timingSafeEqual(given, expected)
}
