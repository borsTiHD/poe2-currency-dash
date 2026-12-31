import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PoeLeague } from '~~/shared/types/poe'

const fetchLeagues = vi.fn<() => Promise<PoeLeague[]>>()
const hasSnapshotsForLeague = vi.fn<(league: string) => Promise<boolean>>()
const readNewestSnapshotLeagues = vi.fn<() => Promise<string[]>>()
let providerName = 'poe2scout'
let runtime: { snapshot: { leagues: string } } = { snapshot: { leagues: '' } }

vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: providerName, fetchLeagues })
}))
const fetchCurrentLeagueNames = vi.fn<() => Promise<string[]>>(async () => [])
vi.mock('~~/server/utils/providers/poe2scout', () => ({
  fetchCurrentLeagueNames: () => fetchCurrentLeagueNames(),
  pickPrimaryCurrentLeague: (names: string[]) => names.find(name => !name.startsWith('Hardcore')) ?? names[0]
}))
vi.mock('~~/server/utils/snapshotStore', () => ({
  hasSnapshotsForLeague: (league: string) => hasSnapshotsForLeague(league),
  readNewestSnapshotLeagues: () => readNewestSnapshotLeagues()
}))

const globals = globalThis as unknown as Record<string, unknown>
globals.useRuntimeConfig = () => runtime
globals.createError = (input: Record<string, unknown>) => Object.assign(new Error(String(input.statusMessage ?? 'error')), input)

const { assertKnownLeague, clearLeaguesCache, getLeagues, LEAGUES_FAILURE_PAUSE_MS, LEAGUES_RETRY_MS, rememberAutoSnapshotLeague, resolveConfiguredSnapshotLeagues, resolveRecordedLeagues, resolveScheduledLeagues } = await import('~~/server/utils/leagues')

beforeEach(() => {
  runtime = { snapshot: { leagues: '' } }
  providerName = 'poe2scout'
  clearLeaguesCache()
  readNewestSnapshotLeagues.mockReset().mockResolvedValue([])
  fetchLeagues.mockReset()
  fetchCurrentLeagueNames.mockReset().mockResolvedValue([])
  rememberAutoSnapshotLeague(null)
  hasSnapshotsForLeague.mockReset()
  hasSnapshotsForLeague.mockResolvedValue(false)
})

describe('assertKnownLeague', () => {
  it('accepts leagues listed by the provider and rejects unknown ones', async () => {
    fetchLeagues.mockResolvedValue([{ id: 'standard', name: 'Standard' }, { id: 'abyss', name: 'Rise of the Abyssal', isCurrent: true }])
    await expect(assertKnownLeague('Rise of the Abyssal')).resolves.toBeUndefined()
    await expect(assertKnownLeague('random-league-123')).rejects.toMatchObject({ statusCode: 400 })
    expect(hasSnapshotsForLeague).not.toHaveBeenCalled()
  })

  it('rejects empty and overly long names without loading leagues', async () => {
    await expect(assertKnownLeague('')).rejects.toMatchObject({ statusCode: 400 })
    await expect(assertKnownLeague('x'.repeat(101))).rejects.toMatchObject({ statusCode: 400 })
    expect(fetchLeagues).not.toHaveBeenCalled()
  })

  it('always accepts configured snapshot leagues', async () => {
    runtime = { snapshot: { leagues: 'Custom League, Other' } }
    expect(resolveConfiguredSnapshotLeagues()).toEqual(['Custom League', 'Other'])
    await expect(assertKnownLeague('Custom League')).resolves.toBeUndefined()
    expect(fetchLeagues).not.toHaveBeenCalled()
  })

  it('falls back to stored snapshots when the league list is unavailable', async () => {
    fetchLeagues.mockRejectedValue(new Error('upstream down'))
    hasSnapshotsForLeague.mockImplementation(async league => league === 'Known Local')
    await expect(assertKnownLeague('Known Local')).resolves.toBeUndefined()
    await expect(assertKnownLeague('Unknown')).rejects.toMatchObject({ statusCode: 503 })
  })
})

describe('recorded and scheduled leagues', () => {
  it('uses the configured leagues for both', async () => {
    runtime = { snapshot: { leagues: 'Rise, Standard' } }
    expect(await resolveRecordedLeagues()).toEqual(['Rise', 'Standard'])
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Rise', 'Standard'], resolved: true })
    expect(fetchLeagues).not.toHaveBeenCalled()
    expect(fetchCurrentLeagueNames).not.toHaveBeenCalled()
  })

  it('records the league the scheduler picked automatically', async () => {
    fetchCurrentLeagueNames.mockResolvedValue(['Hardcore Rise', 'Rise'])
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Rise'], resolved: true })
    expect(await resolveRecordedLeagues()).toEqual(['Rise'])
    expect(fetchLeagues).not.toHaveBeenCalled()
  })

  it('falls back to the cached league list, and to unknown without one', async () => {
    fetchLeagues.mockResolvedValue([{ id: 's', name: 'Standard' }, { id: 'h', name: 'Hardcore Rise', isCurrent: true }, { id: 'r', name: 'Rise', isCurrent: true }])
    expect(await resolveRecordedLeagues()).toEqual(['Rise'])
    rememberAutoSnapshotLeague(null)
    clearLeaguesCache()
    fetchLeagues.mockRejectedValue(new Error('down'))
    expect(await resolveRecordedLeagues()).toBeNull()
  })

  it('marks a failed automatic lookup as unresolved', async () => {
    fetchCurrentLeagueNames.mockRejectedValue(new Error('down'))
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Standard'], resolved: false })
    fetchLeagues.mockRejectedValue(new Error('down'))
    expect(await resolveRecordedLeagues()).toBeNull()
  })

  it('keeps recording the league of an earlier run while the lookup fails', async () => {
    fetchCurrentLeagueNames.mockResolvedValueOnce(['Rise']).mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce([])
    await resolveScheduledLeagues('[test]')
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Rise'], resolved: false })
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Rise'], resolved: false })
    expect(readNewestSnapshotLeagues).not.toHaveBeenCalled()
  })

  it('continues with the league of the newest snapshots after a restart', async () => {
    fetchCurrentLeagueNames.mockRejectedValue(new Error('down'))
    fetchLeagues.mockRejectedValue(new Error('down'))
    readNewestSnapshotLeagues.mockResolvedValue(['Hardcore Rise', 'Standard', 'Rise'])
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Rise'], resolved: false })
    readNewestSnapshotLeagues.mockRejectedValue(new Error('no database'))
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Standard'], resolved: false })
  })
})

describe('cached league list', () => {
  const RISE = { id: 'rise', name: 'Rise' }
  const NEXT = { id: 'next', name: 'Next' }
  const STANDARD = { id: 'standard', name: 'Standard' }
  const START = Date.UTC(2026, 11, 31, 12)
  const HOURS_6 = 6 * 3_600_000
  const later = (ms: number) => vi.setSystemTime(Date.now() + ms)
  const current = async () => (await getLeagues()).filter(league => league.isCurrent).map(league => league.name)
  const names = async () => (await getLeagues()).map(league => league.name)
  /** Answers with the old list and loads the new one in the background. */
  async function revalidate() {
    await getLeagues()
    await vi.waitFor(async () => expect(fetchLeagues.mock.results.at(-1)).toBeDefined())
    await new Promise(resolve => setTimeout(resolve, 0))
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(START)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    providerName = 'poe.ninja'
    fetchLeagues.mockResolvedValue([RISE, STANDARD])
    fetchCurrentLeagueNames.mockResolvedValue(['Rise'])
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('loads the list once for the configured time, also for requests at the same moment', async () => {
    expect(await Promise.all([current(), current()])).toEqual([['Rise'], ['Rise']])
    later(HOURS_6 - 1)
    expect(await current()).toEqual(['Rise'])
    expect(fetchLeagues).toHaveBeenCalledTimes(1)
  })

  it('answers with the old list while a new one is loaded', async () => {
    await getLeagues()
    later(HOURS_6)
    fetchLeagues.mockResolvedValue([NEXT, RISE, STANDARD])
    fetchCurrentLeagueNames.mockResolvedValue(['Next'])
    expect(await current()).toEqual(['Rise'])
    await revalidate()
    expect(await current()).toEqual(['Next'])
    expect(fetchLeagues).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['fails', () => fetchCurrentLeagueNames.mockRejectedValue(new Error('down'))],
    ['is empty', () => fetchCurrentLeagueNames.mockResolvedValue([])]
  ])('keeps the known current league but takes over new ones when the lookup %s', async (_, breakLookup) => {
    await getLeagues()
    later(HOURS_6)
    breakLookup()
    fetchLeagues.mockResolvedValue([NEXT, RISE, STANDARD])
    await revalidate()
    expect(await names()).toEqual(['Next', 'Rise', 'Standard'])
    expect(await current()).toEqual(['Rise'])
    later(LEAGUES_RETRY_MS)
    fetchCurrentLeagueNames.mockResolvedValue(['Next'])
    await revalidate()
    expect(await current()).toEqual(['Next'])
  })

  it.each([
    ['is empty', () => fetchLeagues.mockResolvedValue([])],
    ['cannot be loaded', () => fetchLeagues.mockRejectedValue(new Error('down'))]
  ])('keeps the old list when the new one %s and asks again after a pause', async (_, breakList) => {
    await getLeagues()
    later(HOURS_6)
    breakList()
    await revalidate()
    expect(await current()).toEqual(['Rise'])
    later(LEAGUES_RETRY_MS - 1)
    await getLeagues()
    expect(fetchLeagues).toHaveBeenCalledTimes(2)
    later(1)
    await revalidate()
    expect(fetchLeagues).toHaveBeenCalledTimes(3)
  })

  it('asks again soon when the first list is incomplete', async () => {
    fetchCurrentLeagueNames.mockRejectedValueOnce(new Error('down'))
    expect(await current()).toEqual([])
    expect(await names()).toEqual(['Rise', 'Standard'])
    expect(fetchLeagues).toHaveBeenCalledTimes(1)
    later(LEAGUES_RETRY_MS)
    await revalidate()
    expect(await current()).toEqual(['Rise'])
  })

  it('asks again after a short pause when the first request fails', async () => {
    fetchLeagues.mockRejectedValueOnce(new Error('down'))
    await expect(getLeagues()).rejects.toThrow('down')
    later(LEAGUES_FAILURE_PAUSE_MS - 1)
    await expect(getLeagues()).rejects.toThrow('down')
    expect(fetchLeagues).toHaveBeenCalledTimes(1)
    later(1)
    expect(await current()).toEqual(['Rise'])
  })

  it('keeps no list of another provider', async () => {
    await getLeagues()
    providerName = 'poe2scout'
    fetchLeagues.mockResolvedValue([{ ...NEXT, isCurrent: true }])
    expect(await current()).toEqual(['Next'])
  })
})
