import { IncomingMessage } from 'node:http'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'
import type { H3Event } from 'h3'

const gzipAsync = promisify(gzip)

/** Smaller answers fit into a few packets anyway. */
export const MIN_COMPRESSED_BYTES = 2048

/** Almost as small as the default (6) in little more than half the time. */
const GZIP_LEVEL = 4

const COMPRESSIBLE_TYPE = /^(?:text\/|application\/(?:json|javascript|xml|manifest\+json)|image\/svg)/i
/** Pages and endpoints of the login and the admin area: the size of a compressed answer can give away its content. */
const NEVER_COMPRESSED = /\/(?:admin|login|api\/(?:admin|auth))(?:[/?]|$)/

export function acceptsGzip(header: string | undefined): boolean {
  return (header ?? '').split(',').some((entry) => {
    const [name, ...parameters] = entry.split(';').map(part => part.trim().toLowerCase())
    return name === 'gzip' && !parameters.some(parameter => /^q=0(?:\.0*)?$/.test(parameter))
  })
}

/** The answer as h3 would send it, null for everything else (streams, errors). Bytes (pages rendered by Nuxt) have no default type. */
function toContent(body: unknown): { data: string | Uint8Array, type: string } | null {
  if (typeof body === 'string') return { data: body, type: 'text/html' }
  if (body instanceof Uint8Array) return { data: body, type: '' }
  if (!body || typeof body !== 'object') return null
  const prototype: unknown = Object.getPrototypeOf(body)
  if (!Array.isArray(body) && prototype !== Object.prototype && prototype !== null) return null
  return { data: JSON.stringify(body), type: 'application/json' }
}

/** Compresses HTML and JSON answers. Files below `public/` are already compressed by the build (`nitro.compressPublicAssets`). */
export async function compressResponse(event: H3Event, response: { body?: unknown }): Promise<void> {
  // Requests of the server to itself (server render) have no network in between, and nothing would decompress the answer.
  if (!(event.node.req instanceof IncomingMessage) || event.method === 'HEAD') return
  if (NEVER_COMPRESSED.test(event.node.req.originalUrl ?? event.path)) return
  const status = getResponseStatus(event)
  if (status < 200 || status === 204 || status === 304 || getResponseHeader(event, 'content-encoding')) return

  const content = toContent(response.body)
  if (!content) return
  const type = String(getResponseHeader(event, 'content-type') ?? content.type)
  if (!COMPRESSIBLE_TYPE.test(type)) return
  if (Buffer.byteLength(content.data) < MIN_COMPRESSED_BYTES) return
  appendResponseHeader(event, 'vary', 'Accept-Encoding')
  if (!acceptsGzip(getRequestHeader(event, 'accept-encoding'))) return

  const compressed = await gzipAsync(content.data, { level: GZIP_LEVEL })
  response.body = compressed
  setResponseHeader(event, 'content-type', type)
  setResponseHeader(event, 'content-encoding', 'gzip')
  setResponseHeader(event, 'content-length', compressed.length)
}
