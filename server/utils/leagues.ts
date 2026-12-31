import { getExchangeProvider } from '~~/server/utils/providers'
import { fetchCurrentLeagueNames, pickPrimaryCurrentLeague } from '~~/server/utils/providers/poe2scout'
import { hasSnapshotsForLeague, readNewestSnapshotLeagues } from '~~/server/utils/snapshotStore'
import { resolveCacheLimits, resolveUpstreamLimits } from '~~/server/utils/limits'
import type { PoeLeague } from '~~/shared/types/poe'
import { serverLog } from '~~/server/utils/serverLog'
import { runWithUpstreamPriority } from '~~/server/utils/upstreamFetch'

const MAX_LEAGUE_NAME_LENGTH = 100

/** Pause before an incomplete or failed league list is requested again. */
export const LEAGUES_RETRY_MS = 10 * 60_000

/** Pause after a failed request while there is no list yet, so visitors cannot cause one request each. */
export const LEAGUES_FAILURE_PAUSE_MS = 30_000

interface LeagueList {
  leagues: PoeLeague[]
  /** False when the current league is unknown or the provider named no leagues at all. */
  complete: boolean
}

interface CachedLeagues {
  provider: string
  leagues: PoeLeague[]
  expiresAt: number
}

let cached: CachedLeagues | null = null
let failed: { provider: string, error: unknown, until: number } | null = null
let loading: { provider: string, promise: Promise<PoeLeague[]> } | null = null

export function clearLeaguesCache(): void {
  cached = null
  failed = null
  loading = null
}

/**
 * Loads the leagues served by the configured exchange provider, annotated
 * with the "current" flag. The flag always comes from poe2scout's league
 * endpoint (`IsCurrent`) so the UI can preselect the current league even when
 * exchange data is served by poe.ninja. While that lookup fails, the leagues
 * that were current in the `previous` list keep the flag.
 */
async function fetchLeagueList(previous: PoeLeague[]): Promise<LeagueList> {
  const provider = getExchangeProvider()
  const startedAt = Date.now()
  serverLog.debug('[leagues] loading leagues upstream (cache miss or stale revalidation)', { provider: provider.name })
  const leagues = await provider.fetchLeagues()
  serverLog.debug('[leagues] leagues fetched upstream', {
    provider: provider.name,
    leagues: leagues.length,
    durationMs: Date.now() - startedAt
  })
  if (!leagues.length) return { leagues: previous, complete: false }
  if (provider.name === 'poe2scout' || leagues.some(l => l.isCurrent !== undefined)) {
    return { leagues: leagues.map(l => ({ ...l, isCurrent: l.isCurrent === true })), complete: true }
  }

  let currentNames: string[] = []
  try {
    currentNames = await fetchCurrentLeagueNames()
  } catch (err) {
    serverLog.error('[leagues] failed to resolve current league flag', err)
  }
  const complete = currentNames.length > 0
  const current = new Set(complete ? currentNames : previous.filter(l => l.isCurrent).map(l => l.name))
  return { leagues: leagues.map(l => ({ ...l, isCurrent: current.has(l.name) })), complete }
}

async function loadLeagues(provider: string, previous: CachedLeagues | null): Promise<PoeLeague[]> {
  const ttlMs = resolveCacheLimits().leaguesSeconds * 1000
  const retryMs = Math.min(LEAGUES_RETRY_MS, ttlMs)
  try {
    const { leagues, complete } = await fetchLeagueList(previous?.leagues ?? [])
    cached = { provider, leagues, expiresAt: Date.now() + (complete ? ttlMs : retryMs) }
    return leagues
  } catch (err) {
    if (!previous) {
      failed = { provider, error: err, until: Date.now() + LEAGUES_FAILURE_PAUSE_MS }
      throw err
    }
    serverLog.warn('[leagues] could not refresh the league list, keeping the previous one', err)
    cached = { ...previous, expiresAt: Date.now() + retryMs }
    return previous.leagues
  }
}

/**
 * Cached league list (POE2_CACHE_LEAGUES_MINUTES, default 6h). An outdated list is still answered while
 * a new one is loaded, and a failed or incomplete answer never replaces a good list. Shared by
 * `/api/leagues` and league validation so validation never causes extra upstream calls. Every page needs
 * the list, so it is loaded ahead of the visitor requests and does not wait for a whole snapshot run after
 * a start.
 */
export async function getLeagues(): Promise<PoeLeague[]> {
  const provider = getExchangeProvider().name
  const known = cached?.provider === provider ? cached : null
  if (known && Date.now() < known.expiresAt) return known.leagues
  if (!known && failed?.provider === provider && Date.now() < failed.until) throw failed.error
  if (loading?.provider !== provider) {
    const promise = runWithUpstreamPriority('scheduler', () => loadLeagues(provider, known), {
      maxWaitMs: resolveUpstreamLimits().interactiveMaxWaitMs
    }).finally(() => {
      if (loading?.promise === promise) loading = null
    })
    loading = { provider, promise }
  }
  return known ? known.leagues : await loading.promise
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

/** League to keep recording while the current one cannot be looked up. */
async function resolveLastKnownLeague(logPrefix: string): Promise<string> {
  const [recorded] = await resolveRecordedLeagues() ?? []
  if (recorded) return recorded
  try {
    const stored = pickPrimaryCurrentLeague((await readNewestSnapshotLeagues()).filter(league => league !== 'Standard'))
    if (stored) return stored
  } catch (err) {
    serverLog.warn(`${logPrefix} could not read the league of the newest snapshots`, err)
  }
  return 'Standard'
}

/**
 * Leagues for a scheduler run: the configured leagues, else the current non-hardcore league
 * (fresh from poe2scout). `resolved` is false when that lookup failed and the last known league is used instead.
 */
export async function resolveScheduledLeagues(logPrefix: string): Promise<{ leagues: string[], resolved: boolean }> {
  const configured = resolveConfiguredSnapshotLeagues()
  if (configured.length) return { leagues: configured, resolved: true }
  let failure: unknown = 'no current league in the answer'
  try {
    const current = pickPrimaryCurrentLeague(await fetchCurrentLeagueNames())
    if (current) {
      rememberAutoSnapshotLeague(current)
      return { leagues: [current], resolved: true }
    }
  } catch (err) {
    failure = err
  }
  const league = await resolveLastKnownLeague(logPrefix)
  serverLog.error(`${logPrefix} failed to resolve current league, using ${league}`, failure)
  return { leagues: [league], resolved: false }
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
