import { getExchangeProvider } from '~~/server/utils/providers'
import { fetchCurrentLeagueNames, pickPrimaryCurrentLeague } from '~~/server/utils/providers/poe2scout'
import { hasSnapshotsForLeague } from '~~/server/utils/snapshotStore'
import { resolveCacheLimits } from '~~/server/utils/limits'
import type { PoeLeague } from '~~/shared/types/poe'
import { serverLog } from '~~/server/utils/serverLog'

const MAX_LEAGUE_NAME_LENGTH = 100

/**
 * Loads the leagues served by the configured exchange provider, annotated
 * with the "current" flag. The flag always comes from poe2scout's league
 * endpoint (`IsCurrent`) so the UI can preselect the current league even when
 * exchange data is served by poe.ninja.
 */
export async function fetchLeaguesWithCurrentFlag(): Promise<PoeLeague[]> {
  const provider = getExchangeProvider()
  const startedAt = Date.now()
  serverLog.debug('[leagues] loading leagues upstream (cache miss or stale revalidation)', { provider: provider.name })
  const leagues = await provider.fetchLeagues()
  serverLog.debug('[leagues] leagues fetched upstream', {
    provider: provider.name,
    leagues: leagues.length,
    durationMs: Date.now() - startedAt
  })
  if (provider.name === 'poe2scout' || leagues.some(l => l.isCurrent !== undefined)) {
    return leagues.map(l => ({ ...l, isCurrent: l.isCurrent === true }))
  }

  let currentNames: string[] = []
  try {
    currentNames = await fetchCurrentLeagueNames()
  } catch (err) {
    serverLog.error('[leagues] failed to resolve current league flag', err)
  }
  const current = new Set(currentNames)
  return leagues.map(l => ({ ...l, isCurrent: current.has(l.name) }))
}

let cachedLeagues: (() => Promise<PoeLeague[]>) | null = null

/**
 * Cached league list (POE2_CACHE_LEAGUES_MINUTES, default 6h, SWR, keyed per provider). Shared by `/api/leagues`
 * and league validation so validation never causes extra upstream calls.
 */
export function getLeagues(): Promise<PoeLeague[]> {
  cachedLeagues ??= defineCachedFunction(fetchLeaguesWithCurrentFlag, {
    maxAge: resolveCacheLimits().leaguesSeconds,
    swr: true,
    name: 'poe2-leagues',
    getKey: () => `leagues:${getExchangeProvider().name}`
  })
  return cachedLeagues()
}

export function resolveConfiguredSnapshotLeagues(): string[] {
  const raw: unknown = useRuntimeConfig().snapshot?.leagues
  if (Array.isArray(raw)) return raw.map(String).map(s => s.trim()).filter(Boolean)
  if (typeof raw === 'string') return raw.split(',').map(s => s.trim()).filter(Boolean)
  return []
}

let autoLeague: string | null = null

/** Remembers the current league the schedulers picked automatically (empty POE2_SNAPSHOT_LEAGUES). */
export function rememberAutoSnapshotLeague(league: string | null): void {
  autoLeague = league
}

/**
 * Leagues for a scheduler run: the configured leagues, else the current non-hardcore league
 * (fresh from poe2scout). `resolved` is false when that lookup failed and `Standard` is used instead.
 */
export async function resolveScheduledLeagues(logPrefix: string): Promise<{ leagues: string[], resolved: boolean }> {
  const configured = resolveConfiguredSnapshotLeagues()
  if (configured.length) return { leagues: configured, resolved: true }
  try {
    const current = pickPrimaryCurrentLeague(await fetchCurrentLeagueNames())
    if (current) {
      rememberAutoSnapshotLeague(current)
      return { leagues: [current], resolved: true }
    }
  } catch (err) {
    serverLog.error(`${logPrefix} failed to resolve current league, falling back to Standard`, err)
  }
  return { leagues: ['Standard'], resolved: false }
}

/**
 * Leagues whose snapshots this server records: the configured leagues, else the league the
 * scheduler picked last, else the current league from the cached league list; null when unknown.
 */
export async function resolveRecordedLeagues(): Promise<string[] | null> {
  const configured = resolveConfiguredSnapshotLeagues()
  if (configured.length) return configured
  if (autoLeague) return [autoLeague]
  try {
    const current = pickPrimaryCurrentLeague((await getLeagues()).filter(league => league.isCurrent).map(league => league.name))
    if (current) {
      rememberAutoSnapshotLeague(current)
      return [current]
    }
  } catch (err) {
    serverLog.warn('[leagues] could not resolve the recorded league', err)
  }
  return null
}

/**
 * Rejects league names that are not known, so user input can never trigger
 * upstream requests (or cache entries) for arbitrary leagues. Known means:
 * listed by the provider, or explicitly configured for snapshots. If the
 * provider list is unavailable, leagues with stored snapshots are accepted too.
 */
export async function assertKnownLeague(league: string): Promise<void> {
  if (!league || league.length > MAX_LEAGUE_NAME_LENGTH) {
    throw createError({ statusCode: 400, statusMessage: 'Unknown league' })
  }
  if (resolveConfiguredSnapshotLeagues().includes(league)) return

  let leagues: PoeLeague[] | null = null
  try {
    leagues = await getLeagues()
  } catch (err) {
    serverLog.warn('[leagues] league list unavailable for validation', err)
  }
  if (leagues?.length) {
    if (leagues.some(l => l.name === league)) return
    throw createError({ statusCode: 400, statusMessage: 'Unknown league' })
  }
  if (await hasSnapshotsForLeague(league)) return
  throw createError({ statusCode: 503, statusMessage: 'League list is currently unavailable. Please try again later.' })
}
