import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PoeLeague } from '~~/shared/types/poe'

const fetchLeagues = vi.fn<() => Promise<PoeLeague[]>>()
const hasSnapshotsForLeague = vi.fn<(league: string) => Promise<boolean>>()
let runtime: { snapshot: { leagues: string } } = { snapshot: { leagues: '' } }

vi.mock('~~/server/utils/providers', () => ({
  getExchangeProvider: () => ({ name: 'poe2scout', fetchLeagues })
}))
const fetchCurrentLeagueNames = vi.fn<() => Promise<string[]>>(async () => [])
vi.mock('~~/server/utils/providers/poe2scout', () => ({
  fetchCurrentLeagueNames: () => fetchCurrentLeagueNames(),
  pickPrimaryCurrentLeague: (names: string[]) => names.find(name => !name.startsWith('Hardcore')) ?? names[0]
}))
vi.mock('~~/server/utils/snapshotStore', () => ({
  hasSnapshotsForLeague: (league: string) => hasSnapshotsForLeague(league)
}))

const globals = globalThis as unknown as Record<string, unknown>
globals.useRuntimeConfig = () => runtime
globals.defineCachedFunction = (fn: unknown) => fn
globals.createError = (input: Record<string, unknown>) => Object.assign(new Error(String(input.statusMessage ?? 'error')), input)

const { assertKnownLeague, rememberAutoSnapshotLeague, resolveConfiguredSnapshotLeagues, resolveRecordedLeagues, resolveScheduledLeagues } = await import('~~/server/utils/leagues')

beforeEach(() => {
  runtime = { snapshot: { leagues: '' } }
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
    fetchLeagues.mockRejectedValue(new Error('down'))
    expect(await resolveRecordedLeagues()).toBeNull()
  })

  it('marks a failed automatic lookup as unresolved', async () => {
    fetchCurrentLeagueNames.mockRejectedValue(new Error('down'))
    expect(await resolveScheduledLeagues('[test]')).toEqual({ leagues: ['Standard'], resolved: false })
    fetchLeagues.mockRejectedValue(new Error('down'))
    expect(await resolveRecordedLeagues()).toBeNull()
  })
})
