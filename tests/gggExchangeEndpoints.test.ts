import { beforeEach, describe, expect, it, vi } from 'vitest'
import { historyRateLimiter } from '~~/server/utils/rateLimit'
import { installNitroGlobals } from './helpers/nitro'

const readItem = vi.hoisted(() => vi.fn())
const readArbitrage = vi.hoisted(() => vi.fn())
vi.mock('~~/server/utils/gggItemExchange', () => ({ readGggItemExchange: readItem }))
vi.mock('~~/server/utils/gggArbitrage', () => ({ readGggArbitrage: readArbitrage }))
vi.mock('~~/server/utils/leagues', () => ({
  assertKnownLeague: async (league: string) => {
    if (league !== 'Rise') throw Object.assign(new Error('Unknown league'), { statusCode: 400 })
  }
}))

let query: Record<string, unknown> = {}
installNitroGlobals({}, () => query)
type Handler = (event: unknown) => Promise<unknown>
const itemHandler = (await import('~~/server/api/ggg-exchange/item.get')).default as unknown as Handler
const arbitrageHandler = (await import('~~/server/api/ggg-exchange/arbitrage.get')).default as unknown as Handler

beforeEach(() => {
  historyRateLimiter.reset()
  readItem.mockResolvedValue('item')
  readArbitrage.mockResolvedValue('arbitrage')
})

describe('GET /api/ggg-exchange/item', () => {
  it('passes the parameters on and fills in the defaults', async () => {
    query = { league: 'Rise', id: 'annul' }
    expect(await itemHandler({})).toBe('item')
    expect(readItem).toHaveBeenLastCalledWith('Rise', 'Currency', 'annul', '7d')
    query = { league: 'Rise', type: 'Runes', id: 'iron', range: '30d' }
    await itemHandler({})
    expect(readItem).toHaveBeenLastCalledWith('Rise', 'Runes', 'iron', '30d')
  })

  it.each([
    [{ league: undefined }],
    [{ league: 'Other' }],
    [{ type: 'Nope' }],
    [{ id: undefined }],
    [{ id: 'x'.repeat(201) }],
    [{ range: '1h' }]
  ])('rejects %j', async (change) => {
    query = { league: 'Rise', id: 'annul', ...change }
    await expect(itemHandler({})).rejects.toMatchObject({ statusCode: 400 })
    expect(readItem).not.toHaveBeenCalled()
  })
})

describe('GET /api/ggg-exchange/arbitrage', () => {
  it('passes the parameters on and fills in the defaults', async () => {
    query = { league: 'Rise' }
    expect(await arbitrageHandler({})).toBe('arbitrage')
    expect(readArbitrage).toHaveBeenLastCalledWith('Rise', 'exalted', 6)
    query = { league: 'Rise', base: 'divine', window: '24' }
    await arbitrageHandler({})
    expect(readArbitrage).toHaveBeenLastCalledWith('Rise', 'divine', 24)
  })

  it.each([
    [{ league: undefined }],
    [{ league: 'Other' }],
    [{ base: 'annul' }],
    [{ window: '2' }],
    [{ window: 'x' }]
  ])('rejects %j', async (change) => {
    query = { league: 'Rise', ...change }
    await expect(arbitrageHandler({})).rejects.toMatchObject({ statusCode: 400 })
    expect(readArbitrage).not.toHaveBeenCalled()
  })
})
