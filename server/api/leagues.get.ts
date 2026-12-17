import { getLeagues } from '~~/server/utils/leagues'
import type { PoeLeague } from '~~/shared/types/poe'

/**
 * Returns the leagues served by the configured exchange provider, annotated
 * with the "current" flag. Cached server-side for 6h (see server/utils/leagues.ts).
 */
export default defineEventHandler((): Promise<PoeLeague[]> => getLeagues())
