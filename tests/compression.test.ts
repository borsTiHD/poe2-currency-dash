import { createServer, request as httpRequest, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { gunzipSync } from 'node:zlib'
import * as h3 from 'h3'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

Object.assign(globalThis, h3)
const { acceptsGzip, compressResponse, MIN_COMPRESSED_BYTES } = await import('~~/server/utils/compression')

const DATA = { name: 'Göttliche Sphäre', values: Array.from({ length: 1000 }, (_, i) => i) }
const PAGE = `<p>${'ä'.repeat(MIN_COMPRESSED_BYTES)}</p>`
let server: Server
let handle: ReturnType<typeof h3.toWebHandler>

beforeAll(async () => {
  const app = h3.createApp({ onError: () => {}, onBeforeResponse: (event, response) => compressResponse(event, response) })
  const json = h3.defineEventHandler(() => DATA)
  app.use(h3.createRouter()
    .get('/json', json)
    .get('/list', h3.defineEventHandler(() => DATA.values))
    .get('/page', h3.defineEventHandler(() => PAGE))
    .get('/bytes', h3.defineEventHandler((event) => {
      h3.setResponseHeader(event, 'content-type', 'text/html;charset=utf-8')
      return Buffer.from(PAGE)
    }))
    .get('/unknown', h3.defineEventHandler(() => Buffer.from(PAGE)))
    .get('/text', h3.defineEventHandler((event) => {
      h3.setResponseHeader(event, 'content-type', 'text/plain; version=0.0.4')
      return PAGE
    }))
    .get('/small', h3.defineEventHandler(() => ({ ok: true })))
    .get('/picture', h3.defineEventHandler((event) => {
      h3.setResponseHeader(event, 'content-type', 'image/png')
      return Buffer.alloc(5000, 1)
    }))
    .get('/encoded', h3.defineEventHandler((event) => {
      h3.setResponseHeader(event, 'content-encoding', 'br')
      return PAGE
    }))
    .get('/failure', h3.defineEventHandler(() => {
      throw h3.createError({ statusCode: 400, statusMessage: 'Invalid league', data: DATA })
    }))
    .get('/unchanged', h3.defineEventHandler((event) => {
      h3.setResponseStatus(event, 304)
      return ''
    }))
    .get('/api/admin/tracked-items', json)
    .get('/base/api/auth/session', json)
    .get('/admin', h3.defineEventHandler(() => PAGE)))
  handle = h3.toWebHandler(app)
  server = createServer(h3.toNodeListener(app))
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
})

afterAll(() => new Promise(resolve => server.close(resolve)))

function get(path: string, { encoding = 'gzip, deflate, br', method = 'GET' } = {}): Promise<{ status: number, headers: IncomingHttpHeaders, body: Buffer }> {
  return new Promise((resolve, reject) => {
    httpRequest({ port: (server.address() as AddressInfo).port, host: '127.0.0.1', path, method, agent: false, headers: { 'accept-encoding': encoding } }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(chunks) }))
    }).on('error', reject).end()
  })
}

describe('compressResponse', () => {
  it.each([
    ['/json', 'application/json', JSON.stringify(DATA)],
    ['/list', 'application/json', JSON.stringify(DATA.values)],
    ['/page', 'text/html', PAGE],
    ['/bytes', 'text/html;charset=utf-8', PAGE],
    ['/text?a=1', 'text/plain; version=0.0.4', PAGE]
  ])('sends %s compressed with the same content', async (path, type, text) => {
    const { headers, body } = await get(path)
    expect(headers).toMatchObject({ 'content-encoding': 'gzip', 'content-type': type, 'vary': 'Accept-Encoding', 'content-length': String(body.length) })
    expect(gunzipSync(body).toString()).toBe(text)
    expect(body.length).toBeLessThan(Buffer.byteLength(text))
  })

  it('sends the plain answer to clients without gzip and names the header it depends on', async () => {
    for (const encoding of ['', 'br', 'gzip;q=0']) {
      const { headers, body } = await get('/json', { encoding })
      expect(headers['content-encoding'], encoding).toBeUndefined()
      expect(headers.vary).toBe('Accept-Encoding')
      expect(JSON.parse(body.toString())).toEqual(DATA)
    }
  })

  it.each(['/small', '/picture', '/unknown', '/failure', '/unchanged'])('leaves %s alone', async (path) => {
    expect((await get(path)).headers['content-encoding']).toBeUndefined()
  })

  it('keeps an encoding that is already set and the size of HEAD answers', async () => {
    expect((await get('/encoded')).headers['content-encoding']).toBe('br')
    expect((await get('/json', { method: 'HEAD' })).headers['content-encoding']).toBeUndefined()
  })

  it.each(['/api/admin/tracked-items', '/base/api/auth/session', '/admin'])('never compresses %s', async (path) => {
    const { status, headers } = await get(path)
    expect(status).toBe(200)
    expect(headers['content-encoding']).toBeUndefined()
  })

  it('answers requests of the server to itself as they are', async () => {
    const response = await handle(new Request('http://localhost/json', { headers: { 'accept-encoding': 'gzip' } }))
    expect(response.headers.get('content-encoding')).toBeNull()
    expect(await response.json()).toEqual(DATA)
  })
})

describe('acceptsGzip', () => {
  it.each([['gzip', true], ['br, GZIP;q=0.5', true], ['gzip; q=1.0', true], ['gzip;q=0.0', false], ['x-gzip', false], [undefined, false]])('%s -> %s', (header, expected) => {
    expect(acceptsGzip(header)).toBe(expected)
  })
})
