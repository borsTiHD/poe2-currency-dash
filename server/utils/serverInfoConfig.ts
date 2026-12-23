import type { H3Event } from 'h3'
import type { ServerInfoAccess } from '~~/shared/types/poe'
import { requireAdmin } from '~~/server/utils/adminSession'
import { resolveOidcState } from '~~/server/utils/oidcConfig'
import { serverLog } from '~~/server/utils/serverLog'
import { parseBoolean } from '~~/server/utils/tradeConfig'

export function resolveServerInfoEnabled(): boolean {
  const raw: unknown = useRuntimeConfig().serverInfo?.enabled
  return parseBoolean(raw, true)
}

function readServerInfoAccess(): { access: ServerInfoAccess, valid: boolean } {
  const raw: unknown = useRuntimeConfig().serverInfo?.access
  if (raw === undefined || raw === null || raw === '') return { access: 'public', valid: true }
  const value = String(raw).trim().toLowerCase()
  if (value === 'public' || value === 'admin') return { access: value, valid: true }
  return { access: 'admin', valid: false }
}

/** `POE2_SERVER_INFO_ACCESS`; an unknown value counts as `admin`, so a typo never opens the page. */
export function resolveServerInfoAccess(): ServerInfoAccess {
  return readServerInfoAccess().access
}

/** Every endpoint with server info data calls this first: 404 when off, 401/503 without an admin session. */
export async function assertServerInfoAccess(event: H3Event): Promise<void> {
  if (!resolveServerInfoEnabled()) throw createError({ statusCode: 404, statusMessage: 'Not Found' })
  if (resolveServerInfoAccess() === 'admin') await requireAdmin(event)
}

export function warnAboutServerInfoAccess(): void {
  if (!resolveServerInfoEnabled()) return
  const { access, valid } = readServerInfoAccess()
  if (!valid) serverLog.warn('[config] POE2_SERVER_INFO_ACCESS must be "public" or "admin", using "admin"')
  if (access === 'admin' && resolveOidcState().status !== 'ready') {
    serverLog.warn('[config] the server info is limited to admins, but the OIDC login is not configured: nobody can open it (see docs/authentication.md)')
  }
}
