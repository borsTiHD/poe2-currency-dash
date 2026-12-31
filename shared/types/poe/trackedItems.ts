import type { TradeQueryParams } from '../../utils/tradeQuery'

export type TradeItemRarity = NonNullable<TradeQueryParams['rarity']>

/** An entry of `tracked-items.json`: a GGG Trade search with an id. */
export interface TrackedItemProfile extends TradeQueryParams {
  id: string
  label?: string
  enabled?: boolean
}

export interface TrackedItemsResponse {
  items: TrackedItemProfile[]
  /** Ids whose price is being fetched right now, because they were just added or changed. */
  refreshing: string[]
  /** Next regular price run, null while trade is off. */
  nextRunAt: number | null
}

export type TrackedItemField = keyof TrackedItemProfile
export type TrackedItemErrorCode = 'required' | 'invalid' | 'tooLong' | 'range' | 'belowMin' | 'idFormat' | 'reserved' | 'taken' | 'limit'
export type TrackedItemErrors = Partial<Record<TrackedItemField, TrackedItemErrorCode>>
