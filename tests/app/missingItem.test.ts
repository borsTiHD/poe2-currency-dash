import { describe, expect, it } from 'vitest'
import type { TrackedItemsResponse } from '~~/shared/types/poe'
import { missingItemReason } from '~/utils/missingItem'
import { TRACKED_ITEM_POLL_MS, trackedPriceUpdateDelay } from '~/utils/trackedPrices'

const TRACKED: TrackedItemsResponse = {
  items: [{ id: 'belt', baseType: 'Heavy Belt', enabled: true }, { id: 'ring', baseType: 'Gold Ring', enabled: true }],
  refreshing: ['ring'],
  nextRunAt: 1
}

function reason(options: Partial<Parameters<typeof missingItemReason>[0]>) {
  return missingItemReason({ id: 'belt', type: 'TrackedItems', leagueNotRecorded: false, tracked: TRACKED, failed: false, ...options })
}

describe('missingItemReason', () => {
  it('tells tracked items without a price from unknown ones', () => {
    expect(reason({})).toBe('noPrice')
    expect(reason({ id: 'ring' })).toBe('fetching')
    expect(reason({ id: 'gone' })).toBe('untracked')
    expect(reason({ id: 'ring', leagueNotRecorded: true })).toBe('otherLeague')
  })

  it('claims nothing before the tracked items are loaded', () => {
    expect(reason({ tracked: undefined })).toBe('checking')
    expect(reason({ tracked: undefined, failed: true })).toBe('unknown')
  })

  it('keeps the general message for other categories', () => {
    expect(reason({ type: 'Currency' })).toBe('unknown')
  })
})

describe('trackedPriceUpdateDelay', () => {
  const retry = (nextRetryAt: number) => ({ id: 'belt', league: 'Rise', error: 'x', nextRetryAt })

  it('asks often during a request, after the next retry otherwise, and never without either', () => {
    expect(trackedPriceUpdateDelay({ refreshing: ['belt'], retries: [retry(500_000)] }, 0)).toBe(TRACKED_ITEM_POLL_MS)
    expect(trackedPriceUpdateDelay({ refreshing: [], retries: [retry(500_000), retry(60_000)] }, 0)).toBe(75_000)
    expect(trackedPriceUpdateDelay({ refreshing: [], retries: [retry(60_000)] }, 90_000)).toBe(15_000)
    expect(trackedPriceUpdateDelay({ refreshing: [], retries: [] }, 0)).toBeNull()
  })
})
