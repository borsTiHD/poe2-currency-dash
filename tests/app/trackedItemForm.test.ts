import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import type { TrackedItemProfile } from '~~/shared/types/poe'
import { buildTradeSearchBody } from '~~/shared/utils/tradeQuery'
import { mergeTrackedItemEntry, readTrackedItemProfile, validateTrackedItem } from '~~/shared/utils/trackedItems'
import { buildEditorQuery, editorFromItem, emptyEditor, splitResistances, type ItemEditorState } from '~/utils/itemEditor'
import { buildItemPreview } from '~/utils/itemPreview'
import { parseItemText } from '~/utils/itemText'
import { emptyTrackedItem, suggestTrackedItemLabel, toTrackedItem, trackedItemToEditor, trackedItemToForm } from '~/utils/trackedItemForm'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const index = buildTradeStatIndex(statFile)
const stats = listTradeStats(statFile)
const form = { ...trackedItemToForm(), id: 'item' }

function paste(text: string): ItemEditorState {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  return editorFromItem(result.item, matchItemMods(result.item, index))
}

/** What is in the file after saving. */
function saved(state: ItemEditorState | null): TrackedItemProfile {
  const { profile, errors } = validateTrackedItem(toTrackedItem(state, form))
  expect(errors).toEqual({})
  return readTrackedItemProfile(JSON.parse(JSON.stringify(mergeTrackedItemEntry(null, profile))))!
}

describe('tracked item form', () => {
  it.each<TrackedItemProfile>([
    readTrackedItemProfile({ id: 'belt', baseType: 'Heavy Belt' })!,
    readTrackedItemProfile({ id: 'zero', baseType: 'Heavy Belt', minItemLevel: 0, minQuality: 0 })!,
    readTrackedItemProfile({ id: 'hh', label: 'HH', name: 'Headhunter', baseType: 'Heavy Belt', rarity: 'any', minItemLevel: 0, maxItemLevel: 80, minQuality: 20, corrupted: false, instantBuyout: false, onlineOnly: false, enabled: false })!,
    readTrackedItemProfile({ id: 'c', baseType: 'Ring', corrupted: true })!,
    readTrackedItemProfile({
      id: 'gloves', category: 'armour.gloves', term: 'Knuckle', maxQuality: 20, minMatches: 1, equipment: { ar: { min: 100, max: 200.5 }, rune_sockets: { min: 2 } },
      stats: [{ ids: ['pseudo.pseudo_total_life'], text: '+# to maximum Life', min: 80 }, { ids: ['explicit.stat_1'], text: 'No longer listed #', max: -2.5 }]
    })!,
    // Saved before the same mods of an item were added up.
    readTrackedItemProfile({
      id: 'twice', category: 'armour.targe', minMatches: 2,
      stats: [{ ids: ['explicit.stat_915769802'], text: '# to Stun Threshold', min: 10 }, { ids: ['explicit.stat_915769802'], text: '# to Stun Threshold', min: 225 }, { ids: ['pseudo.pseudo_total_life'], text: '+# to maximum Life', min: 80 }]
    })!
  ])('returns $id unchanged when nothing was edited', (profile) => {
    for (const list of [stats, null]) {
      const state = trackedItemToEditor(profile, list)
      expect(validateTrackedItem(toTrackedItem(state, trackedItemToForm(profile), profile))).toEqual({ profile, errors: {} })
    }
  })

  it('treats emptied inputs as not set', () => {
    const state = { ...emptyTrackedItem(), baseType: ' Ring ', name: '  ' }
    expect(validateTrackedItem(toTrackedItem(state, { ...form, id: ' ring ', label: ' ' })).profile).toEqual(readTrackedItemProfile({ id: 'ring', baseType: 'Ring' }))
    expect(validateTrackedItem(toTrackedItem(null, form)).errors).toEqual({ baseType: 'required' })
  })

  it.each(Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS, chest2: CHEST_TEXT }))('tracks exactly the search of the example %s', (_, text) => {
    const state = paste(text)
    const all = { ...splitResistances(state), minMatches: 2, corrupted: 'yes' as const, rows: splitResistances(state).rows.map(row => ({ ...row, selected: true })) }
    for (const search of [state, all]) {
      const profile = saved(search)
      expect(buildTradeSearchBody(profile).query).toEqual(buildEditorQuery(search))
      // Opened again, with and without the stat list.
      for (const list of [stats, null]) {
        const opened = trackedItemToEditor(profile, list)
        expect(buildEditorQuery(opened)).toEqual(buildEditorQuery(search))
        expect(validateTrackedItem(toTrackedItem(opened, form)).profile).toEqual(profile)
      }
    }
  })

  it('stores the wording of the game, not the values of the pasted item', () => {
    const state = paste(CHEST_TEXT)
    const profile = saved({ ...state, looseness: 80, rows: state.rows.map(row => row.text?.includes('increased Armour') ? { ...row, selected: true } : row) })
    expect(profile.stats?.map(stat => stat.text)).toEqual(expect.arrayContaining(['+# to maximum Life', '#% increased Armour (Local)']))
    const preview = buildItemPreview(trackedItemToEditor(profile, null))
    expect(preview.mods.flat().map(line => line.text)).toEqual(expect.arrayContaining(['+200 to maximum Life', '61% increased Armour']))
  })

  it('keeps names exact for uniques and searches other ones as text', () => {
    expect(saved({ ...emptyEditor(), name: 'Headhunter', rarity: 'unique' })).toMatchObject({ name: 'Headhunter', term: undefined })
    expect(saved({ ...emptyEditor(), name: 'Gloom', rarity: 'rare' })).toMatchObject({ name: undefined, term: 'Gloom' })
    const before = readTrackedItemProfile({ id: 'hh', name: 'Headhunter', rarity: 'any' })!
    expect(toTrackedItem({ ...trackedItemToEditor(before, null), name: 'Mageblood' }, form, before)).toMatchObject({ name: undefined, term: 'Mageblood' })
  })

  it('suggests a name only for searches without one', () => {
    expect(suggestTrackedItemLabel(paste(CHEST_TEXT))).toBe('Gloom Hide (Soldier Cuirass)')
    expect(suggestTrackedItemLabel({ ...emptyEditor(), category: 'armour.gloves' })).toBe('Gloves')
    expect(suggestTrackedItemLabel({ ...emptyEditor(), baseType: 'Heavy Belt' })).toBe('')
    expect(suggestTrackedItemLabel(null)).toBe('')
  })
})
