import type { H3Event } from 'h3'
import type { AdminErrorData } from '~~/shared/types/poe'
import { assertSameOrigin, requireAdmin } from '~~/server/utils/adminSession'

export const MAX_ADMIN_BODY_BYTES = 16 * 1024

/** First call of every endpoint below `/api/admin` that only reads. */
export async function assertAdminRead(event: H3Event): Promise<void> {
  setResponseHeader(event, 'cache-control', 'no-store')
  await requireAdmin(event)
}

/** First call of every endpoint below `/api/admin` that changes something. */
export async function assertAdminWrite(event: H3Event): Promise<void> {
  setResponseHeader(event, 'cache-control', 'no-store')
  assertSameOrigin(event, await requireAdmin(event))
}

/** `assertAdminWrite` plus the JSON object of the request body. */
export async function readAdminBody(event: H3Event): Promise<Record<string, unknown>> {
  await assertAdminWrite(event)
  const contentType = getRequestHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') throw createError({ statusCode: 415, statusMessage: 'JSON expected' })
  const tooLarge = () => createError({ statusCode: 413, statusMessage: 'Request too large' })
  if (Number(getRequestHeader(event, 'content-length') ?? 0) > MAX_ADMIN_BODY_BYTES) throw tooLarge()
  const raw = await readRawBody(event) ?? ''
  if (Buffer.byteLength(raw) > MAX_ADMIN_BODY_BYTES) throw tooLarge()
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    body = null
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw createError({ statusCode: 400, statusMessage: 'Invalid JSON' })
  return body as Record<string, unknown>
}

/** Error with a code for the texts of the admin area. */
export function adminError(statusCode: number, statusMessage: string, data: AdminErrorData) {
  return createError({ statusCode, statusMessage, data })
}
