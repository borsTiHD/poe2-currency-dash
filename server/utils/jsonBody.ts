import { IncomingMessage } from 'node:http'
import type { H3Event } from 'h3'

/** Request body as text, null as soon as it has more than `maxBytes` (a chunked body has no `Content-Length` that would tell before). */
async function readLimitedBody(event: H3Event, maxBytes: number): Promise<string | null> {
  const request = event.node.req
  // Requests that never went over the network (tests, internal calls) already have their body in memory.
  if (!(request instanceof IncomingMessage)) {
    const raw = await readRawBody(event) ?? ''
    return Buffer.byteLength(raw) > maxBytes ? null : raw
  }
  return await new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const finish = (text: string | null) => {
      request.off('data', onData).off('end', onEnd).off('error', reject)
      resolve(text)
    }
    const onData = (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        request.pause()
        finish(null)
      } else {
        chunks.push(chunk)
      }
    }
    const onEnd = () => finish(Buffer.concat(chunks).toString('utf8'))
    request.on('data', onData).on('end', onEnd).on('error', reject)
  })
}

/** JSON object of the request body: 415 for other content types, 413 when it is too large, 400 for anything else. */
export async function readJsonBody(event: H3Event, maxBytes: number): Promise<Record<string, unknown>> {
  const contentType = getRequestHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') throw createError({ statusCode: 415, statusMessage: 'JSON expected' })
  const announced = Number(getRequestHeader(event, 'content-length') ?? 0)
  const raw = announced > maxBytes ? null : await readLimitedBody(event, maxBytes)
  if (raw === null) {
    // Ends the connection after the answer, otherwise the rest of the body would still be received.
    setResponseHeader(event, 'connection', 'close')
    throw createError({ statusCode: 413, statusMessage: 'Request too large' })
  }
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    body = null
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw createError({ statusCode: 400, statusMessage: 'Invalid JSON' })
  return body as Record<string, unknown>
}
