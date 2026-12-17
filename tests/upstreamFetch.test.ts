import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals, jsonResponse, settleWithTimers, type TestError } from './helpers/nitro'

installNitroGlobals({})

const { fetchUpstreamJson } = await import('~~/server/utils/upstreamFetch')

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

let hostCounter = 0
function uniqueUrl(path = '/data') {
  hostCounter++
  return `https://host-${hostCounter}.example${path}`
}

describe('fetchUpstreamJson', () => {
  it('returns parsed JSON and sends accept + user agent headers', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: 1 }))
    const url = uniqueUrl()
    await expect(fetchUpstreamJson(url, { userAgent: 'test-agent/1.0' })).resolves.toEqual({ ok: 1 })
    const [calledUrl, init] = fetchMock.mock.calls[0]!
    expect(calledUrl).toBe(url)
    expect(init?.headers).toMatchObject({ 'accept': 'application/json', 'user-agent': 'test-agent/1.0' })
  })

  it('resolves empty bodies to null and rejects invalid JSON with 502', async () => {
    const url = uniqueUrl()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }))
    await expect(fetchUpstreamJson(url, { minIntervalMs: 0 })).resolves.toBeNull()

    fetchMock.mockResolvedValueOnce(new Response('<html>', { status: 200 }))
    await expect(fetchUpstreamJson(url, { minIntervalMs: 0 })).rejects.toMatchObject({ statusCode: 502 })
  })

  it('propagates non-OK upstream status codes without retrying', async () => {
    fetchMock.mockResolvedValueOnce(new Response('nope', { status: 404 }))
    await expect(fetchUpstreamJson(uniqueUrl())).rejects.toMatchObject({ statusCode: 404 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('spaces requests to the same host but not across hosts', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}))
    const url = uniqueUrl()
    const otherHost = uniqueUrl()

    await fetchUpstreamJson(url, { minIntervalMs: 5000 })
    const second = fetchUpstreamJson(url, { minIntervalMs: 5000 })
    await fetchUpstreamJson(otherHost, { minIntervalMs: 5000 })
    expect(fetchMock).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(4999)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    await second
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('retries after 429 honouring Retry-After and then succeeds', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '7' } }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    const promise = fetchUpstreamJson(uniqueUrl(), { minIntervalMs: 0 })

    await vi.advanceTimersByTimeAsync(6999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await expect(promise).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after maxRetries with a 429 error carrying the backoff', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 429 }))
    const promise = fetchUpstreamJson(uniqueUrl(), { minIntervalMs: 0, maxRetries: 2 })
    const error = await settleWithTimers(promise, vi, 1000).catch((err: TestError) => err)

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(error).toMatchObject({ statusCode: 429, data: { retryAfterMs: 20_000 } })
  })

  it('rethrows network errors', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))
    await expect(fetchUpstreamJson(uniqueUrl())).rejects.toThrow('fetch failed')
  })
})
