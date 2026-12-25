import { describe, expect, it } from 'vitest'
import type { TrackedItemProfile } from '~~/shared/types/poe'
import {
  changesTrackedItemSearch,
  classifyTrackedItems,
  mergeTrackedItemEntry,
  readTrackedItemProfile,
  suggestTrackedItemId,
  validateTrackedItem
} from '~~/shared/utils/trackedItems'

const VALID = { id: 'heavy-belt', baseType: 'Heavy Belt' }
const errorsOf = (input: Record<string, unknown>) => validateTrackedItem({ ...VALID, ...input }).errors

describe('validateTrackedItem', () => {
  it('fills in the same defaults as the config file and drops unknown fields', () => {
    const { profile, errors } = validateTrackedItem({ ...VALID, label: '  Belt  ', secret: 'x' })
    expect(errors).toEqual({})
    expect(profile).toEqual({ ...readTrackedItemProfile(VALID), label: 'Belt' })
    expect(profile).not.toHaveProperty('secret')
    expect(validateTrackedItem({ id: 'headhunter', name: 'Headhunter' }).profile.rarity).toBe('unique')
  })

  it.each([
    [{ id: '' }, { id: 'required' }],
    [{ id: 5 }, { id: 'invalid' }],
    [{ id: 'Heavy Belt' }, { id: 'idFormat' }],
    [{ id: '-belt' }, { id: 'idFormat' }],
    [{ id: 'a/b' }, { id: 'idFormat' }],
    [{ id: '__proto__' }, { id: 'idFormat' }],
    [{ id: 'a'.repeat(81) }, { id: 'tooLong' }],
    [{ id: 'divine' }, { id: 'reserved' }],
    [{ baseType: ' ' }, { baseType: 'required' }],
    [{ baseType: 7 }, { baseType: 'invalid' }],
    [{ name: 'a\nb' }, { name: 'invalid' }],
    [{ label: 'x'.repeat(121) }, { label: 'tooLong' }],
    [{ rarity: 'epic' }, { rarity: 'invalid' }],
    [{ minItemLevel: -1 }, { minItemLevel: 'range' }],
    [{ minItemLevel: 1.5 }, { minItemLevel: 'range' }],
    [{ maxItemLevel: 101 }, { maxItemLevel: 'range' }],
    [{ minQuality: '20' }, { minQuality: 'range' }],
    [{ minItemLevel: 80, maxItemLevel: 79 }, { maxItemLevel: 'belowMin' }],
    [{ corrupted: 'no' }, { corrupted: 'invalid' }],
    [{ instantBuyout: 1 }, { instantBuyout: 'invalid' }],
    [{ onlineOnly: 1 }, { onlineOnly: 'invalid' }],
    [{ enabled: 'true' }, { enabled: 'invalid' }]
  ])('%j -> %j', (input, expected) => {
    expect(errorsOf(input)).toEqual(expected)
  })

  it('reports everything at once and survives values that are no object', () => {
    expect(errorsOf({ id: '', rarity: 'epic' })).toEqual({ id: 'required', rarity: 'invalid' })
    expect(validateTrackedItem(null).errors).toEqual({ id: 'required', baseType: 'required' })
  })
})

describe('config entries', () => {
  it('marks unusable and repeated entries', () => {
    const entries = classifyTrackedItems([VALID, { ...VALID, label: 'Again' }, { id: 'x', label: 'No base' }, 'text'])
    expect(entries.map(entry => entry.status)).toEqual(['ok', 'duplicate', 'invalid', 'invalid'])
    expect(entries[2]).toMatchObject({ index: 2, id: 'x', label: 'No base' })
    expect(entries[3]).toMatchObject({ id: null, label: null })
  })

  it('changes only what differs and keeps unknown fields and the written form of equal values', () => {
    const raw = { id: 'heavy-belt', note: 'mine', baseType: ' Heavy Belt ', maxItemLevel: null, minQuality: 20, corrupted: false }
    const profile = readTrackedItemProfile(raw)!
    expect(mergeTrackedItemEntry(raw, profile)).toEqual(raw)
    expect(mergeTrackedItemEntry(raw, { ...profile, label: 'Belt', minQuality: undefined, enabled: false })).toEqual({
      id: 'heavy-belt', note: 'mine', baseType: ' Heavy Belt ', maxItemLevel: null, corrupted: false, label: 'Belt', enabled: false
    })
  })

  it('tells changes of the search from changes of label and switch', () => {
    const profile = readTrackedItemProfile(VALID)!
    expect(changesTrackedItemSearch(profile, { ...profile, label: 'New', enabled: false })).toBe(false)
    expect(changesTrackedItemSearch(profile, { ...profile, minItemLevel: 82 })).toBe(true)
  })
})

describe('suggestTrackedItemId', () => {
  const suggest = (profile: Omit<TrackedItemProfile, 'id'>, taken: string[] = []) => suggestTrackedItemId(profile, taken)

  it('names the search like the template does', () => {
    expect(suggest({ baseType: 'Heavy Belt', rarity: 'normal', minItemLevel: 82 })).toBe('heavy-belt-normal-ilvl82')
    expect(suggest({ name: 'Atziri\'s Disdäin' })).toBe('atziris-disdain-unique')
    expect(suggest({ baseType: 'Heavy Belt', rarity: 'any', maxItemLevel: 0, minQuality: 20, corrupted: true })).toBe('heavy-belt-any-max0-q20-corrupted')
    expect(suggest({ baseType: '  ' })).toBe('')
  })

  it('avoids taken ids and always passes the validation', () => {
    expect(suggest({ baseType: 'Heavy Belt' }, ['heavy-belt-normal', 'heavy-belt-normal-2'])).toBe('heavy-belt-normal-3')
    const long = suggest({ baseType: 'Very Long Name '.repeat(20), rarity: 'normal', minItemLevel: 82 }, [])
    expect(validateTrackedItem({ ...VALID, id: long }).errors).toEqual({})
  })
})
