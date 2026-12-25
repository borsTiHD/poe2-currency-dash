export interface GggItemEntry {
  name: string
  art?: string
}

export interface GggItemMap {
  version: 1
  generatedAt: string
  source: {
    baseItems: string
    firstExchangeHour: number | null
    lastExchangeHour: number | null
  }
  items: Record<string, GggItemEntry>
}

export interface GggExchangeMarket {
  league?: unknown
  market_pair?: unknown
}

export interface GggExchangeResponse {
  next_change_id?: unknown
  markets?: unknown
}

export interface RepoeBaseItem {
  name?: unknown
  visual_identity?: { dds_file?: unknown } | null
}

export interface BuildGggItemMapInput {
  baseItems: Record<string, RepoeBaseItem>
  exchangeIds: Iterable<string>
  previous?: GggItemMap | null
  baseItemsSource: string
  exchangeHours: number[]
  generatedAt: string
}

export interface BuildGggItemMapResult {
  map: GggItemMap
  added: string[]
  unnamed: string[]
}

export interface GggLineCandidate {
  id: string
  name: string
}

export interface GggLineMatch {
  lineIdByMetadataId: Record<string, string>
  unmatchedMetadataIds: string[]
  ambiguousNames: string[]
}

export const GGG_ITEM_MAP_VERSION = 1

/** Metadata ids of the typical reference currencies (Divine, Exalted, Chaos) in the GGG Currency Exchange. */
export const GGG_REFERENCE_ITEM_IDS = {
  divine: 'Metadata/Items/Currency/CurrencyModValues',
  exalted: 'Metadata/Items/Currency/CurrencyAddModToRare',
  chaos: 'Metadata/Items/Currency/CurrencyRerollRare'
} as const

/**
 * Former exchange ids whose names were taken over by other items: without trades today, but still listed in old
 * order books. They are left out when names are matched to provider lines.
 */
export const GGG_RETIRED_ITEM_IDS: ReadonlySet<string> = new Set([
  'Metadata/Items/Pinnacle/PinnacleKey1',
  'Metadata/Items/Pinnacle/PinnacleKey2',
  'Metadata/Items/Pinnacle/PinnacleKey3'
])

export function normalizeGggItemName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function artPathFromDds(ddsFile: unknown): string | undefined {
  if (typeof ddsFile !== 'string' || !ddsFile) return undefined
  return ddsFile.replace(/^Art\//, '').replace(/\.dds$/i, '') || undefined
}

export function collectExchangeItemIds(response: GggExchangeResponse): Set<string> {
  const ids = new Set<string>()
  if (!Array.isArray(response.markets)) return ids
  for (const market of response.markets as GggExchangeMarket[]) {
    if (!Array.isArray(market?.market_pair)) continue
    for (const id of market.market_pair) {
      if (typeof id === 'string' && id.startsWith('Metadata/')) ids.add(id)
    }
  }
  return ids
}

export function completedExchangeHours(nowMs: number, count: number): number[] {
  const currentHour = Math.floor(nowMs / 3_600_000) * 3600
  const hours: number[] = []
  for (let i = 1; i <= count; i++) hours.push(currentHour - i * 3600)
  return hours
}

function sortedRecord<T>(record: Record<string, T>): Record<string, T> {
  const out: Record<string, T> = {}
  for (const key of Object.keys(record).sort()) out[key] = record[key] as T
  return out
}

export function buildGggItemMap(input: BuildGggItemMapInput): BuildGggItemMapResult {
  const previousItems = input.previous?.items ?? {}
  const ids = new Set<string>([...Object.keys(previousItems), ...input.exchangeIds])
  const items: Record<string, GggItemEntry> = {}
  const added: string[] = []
  const unnamed: string[] = []

  for (const id of ids) {
    const base = input.baseItems[id]
    const name = typeof base?.name === 'string' && base.name.trim() ? base.name.trim() : undefined
    const art = artPathFromDds(base?.visual_identity?.dds_file)
    const entry: GggItemEntry | undefined = name ? (art ? { name, art } : { name }) : previousItems[id]
    if (!entry) {
      unnamed.push(id)
      continue
    }
    items[id] = entry
    if (!previousItems[id]) added.push(id)
  }

  const hours = [...input.exchangeHours, input.previous?.source.firstExchangeHour, input.previous?.source.lastExchangeHour]
    .filter((hour): hour is number => typeof hour === 'number' && Number.isFinite(hour))
  return {
    map: {
      version: GGG_ITEM_MAP_VERSION,
      generatedAt: input.generatedAt,
      source: {
        baseItems: input.baseItemsSource,
        firstExchangeHour: hours.length ? Math.min(...hours) : null,
        lastExchangeHour: hours.length ? Math.max(...hours) : null
      },
      items: sortedRecord(items)
    },
    added: added.sort(),
    unnamed: unnamed.sort()
  }
}

export function matchGggItemsToLines(items: Record<string, GggItemEntry>, lines: Iterable<GggLineCandidate>): GggLineMatch {
  const linesByName = new Map<string, string[]>()
  for (const line of lines) {
    const key = normalizeGggItemName(line.name)
    if (!key) continue
    const ids = linesByName.get(key) ?? []
    if (!ids.includes(line.id)) ids.push(line.id)
    linesByName.set(key, ids)
  }
  const metadataIdsByName = new Map<string, string[]>()
  for (const [metadataId, entry] of Object.entries(items)) {
    if (GGG_RETIRED_ITEM_IDS.has(metadataId)) continue
    const key = normalizeGggItemName(entry.name)
    metadataIdsByName.set(key, [...(metadataIdsByName.get(key) ?? []), metadataId])
  }

  const lineIdByMetadataId: Record<string, string> = {}
  const unmatchedMetadataIds: string[] = []
  const ambiguousNames = new Map<string, string>()
  for (const [metadataId, entry] of Object.entries(items)) {
    const key = normalizeGggItemName(entry.name)
    const lineIds = linesByName.get(key)
    const sameName = metadataIdsByName.get(key) ?? []
    if (!lineIds?.length || GGG_RETIRED_ITEM_IDS.has(metadataId)) {
      unmatchedMetadataIds.push(metadataId)
      continue
    }
    if (lineIds.length > 1 || sameName.length > 1) {
      if (!ambiguousNames.has(key)) ambiguousNames.set(key, entry.name)
      unmatchedMetadataIds.push(metadataId)
      continue
    }
    lineIdByMetadataId[metadataId] = lineIds[0] as string
  }
  return {
    lineIdByMetadataId,
    unmatchedMetadataIds: unmatchedMetadataIds.sort(),
    ambiguousNames: [...ambiguousNames.values()].sort()
  }
}
