import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals, jsonResponse, settleWithTimers, type TestError } from './helpers/nitro'

const runtime: { upstream: Record<string, unknown> } = { upstream: {} }
installNitroGlobals(runtime)

const { fetchUpstreamJson, readUpstreamRateLimits, runWithUpstreamPriority } = await import('~~/server/utils/upstreamFetch')
const { readRateLimitActivity, resetRateLimitActivityForTests } = await import('~~/server/utils/rateLimitActivity')

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'Date'] })
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockReset()
  runtime.upstream = {}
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

describe('fetchUpstreamJson scheduler reservation', () => {
  it('gives scheduler requests the next slot ahead of queued user requests', async () => {
    const order: string[] = []
    fetchMock.mockImplementation(async (input) => {
      order.push(new URL(String(input)).pathname)
      return jsonResponse({})
    })
    const host = uniqueUrl('')

    await fetchUpstreamJson(`${host}/user-1`)
    const user2 = fetchUpstreamJson(`${host}/user-2`)
    const user3 = fetchUpstreamJson(`${host}/user-3`)
    const scheduled = runWithUpstreamPriority('scheduler', () => fetchUpstreamJson(`${host}/scheduler`))

    await vi.advanceTimersByTimeAsync(15_000)
    await Promise.all([user2, user3, scheduled])
    expect(order).toEqual(['/user-1', '/scheduler', '/user-2', '/user-3'])
  })

  it('limits user requests per 5-minute window while scheduler requests keep their reserved budget', async () => {
    runtime.upstream = { interactiveRequestLimit: 2, interactiveMaxWaitSeconds: 600 }
    fetchMock.mockImplementation(async () => jsonResponse({}))
    const host = uniqueUrl('')

    await fetchUpstreamJson(`${host}/a`, { minIntervalMs: 0 })
    await fetchUpstreamJson(`${host}/b`, { minIntervalMs: 0 })
    const third = fetchUpstreamJson(`${host}/c`, { minIntervalMs: 0 })
    await runWithUpstreamPriority('scheduler', () => fetchUpstreamJson(`${host}/s`, { minIntervalMs: 0 }))
    expect(fetchMock).toHaveBeenCalledTimes(3)

    await vi.advanceTimersByTimeAsync(299_999)
    expect(fetchMock).toHaveBeenCalledTimes(3)
    await vi.advanceTimersByTimeAsync(1)
    await third
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('rejects user requests with 503 when no slot is free within the max wait time', async () => {
    runtime.upstream = { interactiveRequestLimit: 1, interactiveMaxWaitSeconds: 10 }
    fetchMock.mockImplementation(async () => jsonResponse({}))
    const host = uniqueUrl('')

    await fetchUpstreamJson(`${host}/a`, { minIntervalMs: 0 })
    await expect(fetchUpstreamJson(`${host}/b`, { minIntervalMs: 0 })).rejects.toMatchObject({ statusCode: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('drops queued user requests that a scheduler burst pushes past their max wait time', async () => {
    runtime.upstream = { interactiveMaxWaitSeconds: 8 }
    fetchMock.mockImplementation(async () => jsonResponse({}))
    const host = uniqueUrl('')

    await fetchUpstreamJson(`${host}/a`)
    const user = fetchUpstreamJson(`${host}/user`).catch((err: TestError) => err)
    const scheduled = runWithUpstreamPriority('scheduler', () => Promise.all([
      fetchUpstreamJson(`${host}/s1`),
      fetchUpstreamJson(`${host}/s2`)
    ]))

    await vi.advanceTimersByTimeAsync(10_000)
    await scheduled
    await expect(user).resolves.toMatchObject({ statusCode: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('limits the wait of a scheduler request when asked to', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}))
    const url = uniqueUrl()
    const options = { maxWaitMs: 12_000 }
    const request = () => runWithUpstreamPriority('scheduler', () => fetchUpstreamJson(url, { minIntervalMs: 5000 }), options)
    const answers = [request(), request(), request()]
    await settleWithTimers(Promise.all(answers), vi)
    expect(fetchMock).toHaveBeenCalledTimes(3)

    fetchMock.mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '600' } }))
    const startedAt = Date.now()
    await expect(settleWithTimers(request(), vi)).rejects.toMatchObject({ statusCode: 503 })
    expect(Date.now() - startedAt).toBeLessThanOrEqual(options.maxWaitMs)
  })

  it('serves only scheduler requests when the user share is 0', async () => {
    runtime.upstream = { interactiveRequestLimit: 0 }
    fetchMock.mockImplementation(async () => jsonResponse({ ok: true }))
    const url = uniqueUrl()

    await expect(fetchUpstreamJson(url)).rejects.toMatchObject({ statusCode: 503 })
    await expect(fetchUpstreamJson(url, { priority: 'scheduler' })).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('applies a 429 cooldown to the whole host', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '20' } }))
      .mockImplementation(async () => jsonResponse({}))
    const host = uniqueUrl('')

    const failed = fetchUpstreamJson(`${host}/a`, { minIntervalMs: 0, maxRetries: 0 }).catch((err: TestError) => err)
    await expect(failed).resolves.toMatchObject({ statusCode: 429 })
    const scheduled = fetchUpstreamJson(`${host}/s`, { minIntervalMs: 0, priority: 'scheduler' })

    await vi.advanceTimersByTimeAsync(19_999)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    await scheduled
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports per-host budget, cooldown and activity for the server info page', async () => {
    resetRateLimitActivityForTests()
    runtime.upstream = { interactiveRequestLimit: 2, interactiveWindowMinutes: 5, interactiveMaxWaitSeconds: 1 }
    fetchMock
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({}))
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'retry-after': '20' } }))
    const host = uniqueUrl('')
    const name = new URL(host).host

    await fetchUpstreamJson(`${host}/a`, { minIntervalMs: 0 })
    await fetchUpstreamJson(`${host}/b`, { minIntervalMs: 0 })
    await expect(fetchUpstreamJson(`${host}/c`, { minIntervalMs: 0 })).rejects.toMatchObject({ statusCode: 503 })
    let state = readUpstreamRateLimits().find(entry => entry.host === name)!
    expect(state).toMatchObject({ status: 'busy', interactive: { used: 2, limit: 2 }, cooldownUntil: null, queued: { scheduler: 0, interactive: 0 } })
    expect(state.interactive.nextSlotAt).toBe(Date.now() + 300_000)

    await expect(fetchUpstreamJson(`${host}/s`, { minIntervalMs: 0, maxRetries: 0, priority: 'scheduler' })).rejects.toMatchObject({ statusCode: 429 })
    state = readUpstreamRateLimits().find(entry => entry.host === name)!
    expect(state.status).toBe('blocked')
    expect(state.cooldownUntil).toBe(Date.now() + 20_000)
    expect(state.lastRateLimitedAt).toBe(Date.now())

    const latest = readRateLimitActivity().at(-1)!
    expect(latest).toMatchObject({ interactive: 2, scheduler: 1, rejected: 1, rateLimited: 1 })
  })
  it('shows the GGG exchange host as scheduler only with its own activity series', async () => {
    resetRateLimitActivityForTests()
    fetchMock.mockResolvedValueOnce(jsonResponse({}))
    const host = uniqueUrl('')
    const name = new URL(host).host
    await fetchUpstreamJson(`${host}/hour`, { minIntervalMs: 0, priority: 'scheduler', role: 'gggExchange' })
    const state = readUpstreamRateLimits().find(entry => entry.host === name)!
    expect(state).toMatchObject({ role: 'gggExchange', status: 'free' })
    expect(readRateLimitActivity().at(-1)).toMatchObject({ ggg: 1, scheduler: 0 })
  })
})
