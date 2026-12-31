import { createServer, request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import * as h3 from 'h3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

Object.assign(globalThis, h3)
const { readJsonBody } = await import('~~/server/utils/jsonBody')

const MAX_BYTES = 2048
let server: Server
let port = 0

beforeAll(async () => {
  const app = h3.createApp({ onError: () => {} })
  app.use(h3.defineEventHandler(event => readJsonBody(event, MAX_BYTES)))
  server = createServer(h3.toNodeListener(app))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  server.closeAllConnections()
  await new Promise(resolve => server.close(resolve))
})

/** Sends the chunks without a content length; `end: false` keeps the request open like a client that never stops. */
function sendChunks(chunks: Array<string | Buffer>, { end = true } = {}): Promise<{ status: number, body: string }> {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ port, host: '127.0.0.1', method: 'POST', headers: { 'content-type': 'application/json', 'transfer-encoding': 'chunked' } }, (response) => {
      let body = ''
      response.on('data', chunk => body += chunk)
      response.on('end', () => {
        resolve({ status: response.statusCode!, body })
        request.destroy()
      })
    })
    request.on('error', reject)
    for (const chunk of chunks) request.write(chunk)
    if (end) request.end()
  })
}

describe('readJsonBody without a content length', () => {
  it('puts chunks together, also within a character', async () => {
    const bytes = Buffer.from(JSON.stringify({ name: 'Göttliche Sphäre' }))
    const split = bytes.indexOf(0xC3) + 1
    const { status, body } = await sendChunks([bytes.subarray(0, split), bytes.subarray(split)])
    expect(status).toBe(200)
    expect(JSON.parse(body)).toEqual({ name: 'Göttliche Sphäre' })
  })

  it('accepts exactly the limit and refuses one byte more', async () => {
    const text = (length: number) => JSON.stringify({ a: 'x'.repeat(length - 8) })
    expect(text(MAX_BYTES)).toHaveLength(MAX_BYTES)
    expect((await sendChunks([text(MAX_BYTES)])).status).toBe(200)
    expect((await sendChunks([text(MAX_BYTES + 1)])).status).toBe(413)
  })

  it('answers a body that never ends as soon as it is too large', async () => {
    const { status } = await sendChunks([Buffer.alloc(MAX_BYTES, 97), Buffer.alloc(MAX_BYTES, 97)], { end: false })
    expect(status).toBe(413)
  })

  it('refuses an empty body and invalid JSON', async () => {
    expect((await sendChunks([])).status).toBe(400)
    expect((await sendChunks(['{'])).status).toBe(400)
  })
})
