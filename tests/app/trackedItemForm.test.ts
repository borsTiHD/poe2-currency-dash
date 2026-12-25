import { describe, expect, it } from 'vitest'
import type { TrackedItemProfile } from '~~/shared/types/poe'
import { readTrackedItemProfile } from '~~/shared/utils/trackedItems'
import { formToTrackedItem, trackedItemToForm } from '~/utils/trackedItemForm'

describe('tracked item form', () => {
  it.each<TrackedItemProfile>([
    readTrackedItemProfile({ id: 'belt', baseType: 'Heavy Belt' })!,
    readTrackedItemProfile({ id: 'hh', label: 'HH', name: 'Headhunter', baseType: 'Heavy Belt', rarity: 'any', minItemLevel: 0, maxItemLevel: 80, minQuality: 20, corrupted: false, instantBuyout: false, onlineOnly: false, enabled: false })!,
    readTrackedItemProfile({ id: 'c', baseType: 'Ring', corrupted: true })!
  ])('returns $id unchanged when nothing was edited', (profile) => {
    expect(formToTrackedItem(trackedItemToForm(profile))).toEqual(profile)
  })

  it('treats emptied inputs as not set', () => {
    const form = { ...trackedItemToForm(), id: ' ring ', baseType: ' Ring ', name: '  ', minItemLevel: null }
    expect(formToTrackedItem(form)).toEqual(readTrackedItemProfile({ id: 'ring', baseType: 'Ring' }))
  })
})
