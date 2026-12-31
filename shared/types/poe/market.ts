import type { PriceOrigin } from '../../utils/priceOrigin'
import type { ChangeRangeMode } from '../constants'
import type { ExchangeType } from './exchange'

/** `ok` = tracked with a fresh snapshot, `stale` = tracked but the latest snapshot is too old. */
export type MarketCategoryStatus = 'ok' | 'stale' | 'empty' | 'untracked'

export interface MarketCategoryInfo {
  type: ExchangeType
  tracked: boolean
  status: MarketCategoryStatus
  latestAt: number | null
  startAt: number | null
  itemCount: number
}

/** Typical currency primary values (divine/exalted/chaos) of a category's start/end snapshot. */
export interface MarketReference {
  start: Record<string, number> | null
  end: Record<string, number>
}

/** Item of any category for searches that do not ask for the category first. */
export interface ItemListEntry {
  type: ExchangeType
  id: string
  name: string
  image?: string
  /** Only when it differs from the name. */
  baseType?: string
}

/** Every known item of a league, from the stored item catalog (recorded categories only). */
export interface ItemListResponse {
  league: string
  items: ItemListEntry[]
}

export interface MarketApiItem extends PriceOrigin {
  type: ExchangeType
  id: string
  name: string
  image?: string
  category?: string
  baseType?: string
  value: number
  startValue?: number
  volume?: number
  listingCount?: number
  /** Start or latest price is not backed by the snapshots around it (brief outlier). */
  unsettled?: true
}

export interface MarketApiResponse {
  league: string
  range: ChangeRangeMode
  generatedAt: number
  intervalMinutes: number
  categories: MarketCategoryInfo[]
  references: Partial<Record<ExchangeType, MarketReference>>
  items: MarketApiItem[]
}
