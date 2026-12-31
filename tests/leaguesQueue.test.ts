import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installNitroGlobals, jsonResponse } from './helpers/nitro'

installNitroGlobals({})

const { getLeagues, clearLeaguesCache } = await import('~~/server/utils/leagues')
const { fetchUpstreamJson, runWithUpstreamPriority } = await import('~~/server/utils/upstreamFetch')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  clearLeaguesCache()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('answers with the leagues while the snapshot run after a start is still loading all categories', async () => {
  const requested: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    requested.push(url)
    if (url.includes('poe2scout')) return jsonResponse([{ Value: 'Rise', IsCurrent: true }])
    return jsonResponse(url.endsWith('/leagues') ? [{ id: 'Rise', name: 'Rise' }] : {})
  })
  const run = runWithUpstreamPriority('scheduler', async () => {
    for (let category = 0; category < 24; category++) await fetchUpstreamJson(`https://poe.ninja/category/${category}`)
  })
  const startedAt = Date.now()
  const answer = getLeagues().then(leagues => ({ leagues, waitedMs: Date.now() - startedAt }), (error: unknown) => ({ error }))
  await vi.advanceTimersByTimeAsync(150_000)
  await run

  expect(await answer).toMatchObject({ leagues: [{ name: 'Rise', isCurrent: true }] })
  expect((await answer as { waitedMs: number }).waitedMs).toBeLessThanOrEqual(10_000)
  expect(requested).toHaveLength(26)
})
