import type { H3Event } from 'h3'

/** JSON object of the request body: 415 for other content types, 413 when it is too large, 400 for anything else. */
export async function readJsonBody(event: H3Event, maxBytes: number): Promise<Record<string, unknown>> {
  const contentType = getRequestHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') throw createError({ statusCode: 415, statusMessage: 'JSON expected' })
  const tooLarge = () => createError({ statusCode: 413, statusMessage: 'Request too large' })
  if (Number(getRequestHeader(event, 'content-length') ?? 0) > maxBytes) throw tooLarge()
  const raw = await readRawBody(event) ?? ''
  if (Buffer.byteLength(raw) > maxBytes) throw tooLarge()
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    body = null
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw createError({ statusCode: 400, statusMessage: 'Invalid JSON' })
  return body as Record<string, unknown>
}
