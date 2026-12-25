import type { H3Event } from 'h3'
import type { AdminErrorData } from '~~/shared/types/poe'
import { assertSameOrigin, requireAdmin } from '~~/server/utils/authSession'
import { readJsonBody } from '~~/server/utils/jsonBody'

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
  return await readJsonBody(event, MAX_ADMIN_BODY_BYTES)
}

/** Error with a code for the texts of the admin area. */
export function adminError(statusCode: number, statusMessage: string, data: AdminErrorData) {
  return createError({ statusCode, statusMessage, data })
}
