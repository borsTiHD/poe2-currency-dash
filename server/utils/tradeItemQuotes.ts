import { and, eq } from 'drizzle-orm'
import { useDb } from '~~/server/utils/db'

export interface TrackedItemQuote {
  league: string
  profileId: string
  updatedAt: number
  price: number
  listingCount?: number
  sampleCount?: number
  totalMatches?: number
  icon?: string
}

export async function upsertTrackedItemQuote(quote: TrackedItemQuote): Promise<void> {
  const { db, tables: { trackedItemQuotes } } = await useDb()
  await db
    .insert(trackedItemQuotes)
    .values({
      league: quote.league,
      profileId: quote.profileId,
      updatedAt: quote.updatedAt,
      price: quote.price,
      listingCount: quote.listingCount ?? null,
      sampleCount: quote.sampleCount ?? null,
      totalMatches: quote.totalMatches ?? null,
      icon: quote.icon ?? null
    })
    .onConflictDoUpdate({
      target: [trackedItemQuotes.league, trackedItemQuotes.profileId],
      set: {
        updatedAt: quote.updatedAt,
        price: quote.price,
        listingCount: quote.listingCount ?? null,
        sampleCount: quote.sampleCount ?? null,
        totalMatches: quote.totalMatches ?? null,
        ...(quote.icon ? { icon: quote.icon } : {})
      }
    })
}

export async function readTrackedItemQuotes(league: string): Promise<Map<string, TrackedItemQuote>> {
  const { db, tables: { trackedItemQuotes } } = await useDb()
  const rows = await db
    .select()
    .from(trackedItemQuotes)
    .where(eq(trackedItemQuotes.league, league))
  const map = new Map<string, TrackedItemQuote>()
  for (const row of rows) {
    map.set(row.profileId, {
      league: row.league,
      profileId: row.profileId,
      updatedAt: Number(row.updatedAt),
      price: Number(row.price),
      listingCount: row.listingCount == null ? undefined : Number(row.listingCount),
      sampleCount: row.sampleCount == null ? undefined : Number(row.sampleCount),
      totalMatches: row.totalMatches == null ? undefined : Number(row.totalMatches),
      icon: row.icon ?? undefined
    })
  }
  return map
}

export async function readTrackedItemQuote(
  league: string,
  profileId: string
): Promise<TrackedItemQuote | undefined> {
  const { db, tables: { trackedItemQuotes } } = await useDb()
  const [row] = await db
    .select()
    .from(trackedItemQuotes)
    .where(and(eq(trackedItemQuotes.league, league), eq(trackedItemQuotes.profileId, profileId)))
    .limit(1)
  if (!row) return undefined
  return {
    league: row.league,
    profileId: row.profileId,
    updatedAt: Number(row.updatedAt),
    price: Number(row.price),
    listingCount: row.listingCount == null ? undefined : Number(row.listingCount),
    sampleCount: row.sampleCount == null ? undefined : Number(row.sampleCount),
    totalMatches: row.totalMatches == null ? undefined : Number(row.totalMatches),
    icon: row.icon ?? undefined
  }
}

/** League and id of every stored quote, including items that are no longer tracked. */
export async function readTrackedItemQuoteKeys(): Promise<Array<{ league: string, profileId: string }>> {
  const { db, tables: { trackedItemQuotes } } = await useDb()
  return await db.select({ league: trackedItemQuotes.league, profileId: trackedItemQuotes.profileId }).from(trackedItemQuotes)
}
