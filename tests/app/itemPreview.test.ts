import { describe, expect, it } from 'vitest'
import tierFile from '~~/shared/data/modTiers.json'
import statFile from '~~/shared/data/tradeStats.json'
import type { ModTierTable } from '~~/shared/utils/modTiers'
import { addRow, editorFromItem, emptyEditor, labelRow, splitResistances, statRow, withRowLimit, type ItemEditorState } from '~/utils/itemEditor'
import { buildItemPreview, hasUnsearched, itemAsPreview, previewSections, searchedPreview, type ItemPreview } from '~/utils/itemPreview'
import { parseItemText } from '~/utils/itemText'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { CHEST_TEXT, EXAMPLE_ITEMS } from './itemTexts'

const index = buildTradeStatIndex(statFile)
const stats = listTradeStats(statFile)

/** Pasted item with the slider at 80 %, so the shown values differ from the ones of the item. */
function paste(text: string) {
  const result = parseItemText(text)
  if (!result.ok) throw new Error(result.problem)
  const pasted = { item: result.item, mods: matchItemMods(result.item, index) }
  return { pasted, state: { ...editorFromItem(result.item, pasted.mods), looseness: 80 } }
}

/** Lines of the card; `-` = not part of the search. */
function lines(preview: ItemPreview) {
  const read = (section: ItemPreview['properties']) => section.map(line => `${line.active ? '' : '- '}${line.label ? `${line.label}: ` : ''}${line.text}`)
  return { values: read(preview.properties), requirements: read(preview.requirements), mods: preview.mods.map(read) }
}

const select = (state: ItemEditorState, label: string, selected: boolean) => ({ ...state, rows: state.rows.map(row => row.label === label || row.text === label ? { ...row, selected } : row) })

describe('item preview', () => {
  it('shows the pasted item with the weakest values the search accepts', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    const preview = buildItemPreview(state, pasted)
    expect(preview).toMatchObject({ rarity: 'rare', name: 'Gloom Hide', baseType: 'Soldier Cuirass', itemClass: 'Body Armour', corrupted: undefined })
    expect(lines(preview)).toEqual({
      values: ['- Quality: +20%', 'Armour: 1398', '- Sockets: 3'],
      requirements: ['- Requires: Level 65, 121 Str', '- Item Level: 80'],
      mods: [
        ['- 36% increased Armour, Evasion and Energy Shield', '- 5% increased maximum Life'],
        ['+200 to maximum Life', '- +188 to Armour', '- 77% increased Armour', '+31% to Cold Resistance', '- +32 to Strength', '+27% to Fire Resistance']
      ]
    })
    // At 100 % it is the item itself.
    expect(lines(buildItemPreview({ ...state, looseness: 100 }, pasted)).mods[1]).toContain('+39% to Cold Resistance')
  })

  it('shares a total between its mods without losing a point', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    for (let looseness = 50; looseness <= 110; looseness += 5) {
      const total = Math.floor(73 * looseness / 100 + 1e-9)
      const shown = lines(buildItemPreview({ ...state, looseness }, pasted)).mods[1]!.filter(line => /Resistance/.test(line))
      expect(shown.reduce((sum, line) => sum + Number(line.match(/\d+/)![0]), 0), String(looseness)).toBe(total)
    }
    // One by one, every resistance keeps its own limit.
    const split = splitResistances(state)
    expect(lines(buildItemPreview(split, pasted)).mods[1]).toEqual(expect.arrayContaining(['+31% to Cold Resistance', '+27% to Fire Resistance']))
    const onlyFire = select(split, 'coldResistance', false)
    expect(lines(buildItemPreview(onlyFire, pasted)).mods[1]).toEqual(expect.arrayContaining(['- +39% to Cold Resistance', '+27% to Fire Resistance']))
  })

  it('follows the choices of the search', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    const changed = select(select(state, 'strength', true), 'life', false)
    expect(lines(buildItemPreview(changed, pasted)).mods[1]).toEqual(expect.arrayContaining(['+25 to Strength', '- +250 to maximum Life']))
    const open = { ...state, rows: state.rows.map(row => row.label === 'life' ? withRowLimit(row, 'min', undefined, 80) : row) }
    expect(lines(buildItemPreview(open, pasted)).mods[1]).toContain('+# to maximum Life')
    // A removed condition leaves the mod on the item; an added one is not on it.
    const removed = { ...state, rows: state.rows.filter(row => row.label !== 'life') }
    const added = addRow(removed, withRowLimit(labelRow('total', 'chaosResistance'), 'min', 20, 80))
    expect(lines(buildItemPreview(added, pasted)).mods[1]).toEqual(expect.arrayContaining(['- +250 to maximum Life', '+20% to Chaos Resistance']))
    expect(buildItemPreview({ ...state, corrupted: 'yes' }, pasted).corrupted).toEqual({ text: 'Corrupted', active: true })
  })

  it('names the tier of the shown value, not of the pasted one', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    const table = tierFile as unknown as ModTierTable
    const tiersOf = (next: ItemEditorState, item = pasted) => Object.fromEntries(buildItemPreview(next, item, table).mods.flat().map(line => [line.text, line.tier]))
    expect(tiersOf(state)).toEqual({
      // Runes have no tiers.
      '36% increased Armour, Evasion and Energy Shield': undefined,
      '5% increased maximum Life': undefined,
      // 80 % of T1 is the start of T2.
      '+200 to maximum Life': 2,
      '+31% to Cold Resistance': 3,
      '+27% to Fire Resistance': 4,
      // Not part of the search, so like on the item.
      '+188 to Armour': 5,
      '77% increased Armour': 4,
      '+32 to Strength': 1
    })
    expect(tiersOf({ ...state, looseness: 100 })).toMatchObject({ '+250 to maximum Life': 1, '+39% to Cold Resistance': 2, '+34% to Fire Resistance': 3 })
    const open = { ...state, rows: state.rows.map(row => row.label === 'life' ? withRowLimit(row, 'min', undefined, 80) : row) }
    expect(tiersOf(open)['+# to maximum Life']).toBeUndefined()
    expect(tiersOf(state, { ...pasted, item: { ...pasted.item, rarity: 'unique' } })['+200 to maximum Life']).toBeUndefined()
    // By hand the item class decides, without one there are no tiers.
    const byHand = addRow({ ...emptyEditor(), category: 'armour.gloves' }, withRowLimit(labelRow('total', 'life'), 'min', 140, 100))
    expect(buildItemPreview(byHand, undefined, table).mods).toEqual([[{ kind: 'explicit', value: 'life', text: '+140 to maximum Life', tier: 1, rows: ['total.life'], active: true }]])
    expect(buildItemPreview({ ...byHand, category: '' }, undefined, table).mods[0]![0]!.tier).toBeUndefined()
  })

  it('shows values strengthened by quality with the tier of the value without it', () => {
    const table = tierFile as unknown as ModTierTable
    const tiersOf = (text: string, looseness: number) => {
      const { pasted, state } = paste(text)
      return buildItemPreview({ ...state, looseness }, pasted, table).mods.flat().map(line => [line.text, line.tier])
    }
    const ring = tiersOf(GEAR_ITEMS.qualityRing, 100)
    expect(ring).toContainEqual(['+8% to all Elemental Resistances', undefined])
    // 19 alone would be above every tier.
    expect(ring).toContainEqual(['+19% to all Elemental Resistances', 1])
    // 102 needs a rolled value of 85, which is T3; 102 itself would be T2.
    expect(tiersOf(EXAMPLE_ITEMS.ring, 100)).toContainEqual(['+120 to maximum Life', 2])
    expect(tiersOf(EXAMPLE_ITEMS.ring, 85)).toContainEqual(['+102 to maximum Life', 3])
  })

  it('shares the sum of a mod the item has twice', () => {
    const table = tierFile as unknown as ModTierTable
    const { pasted, state } = paste(GEAR_ITEMS.rareTarge)
    const shown = (looseness: number) => buildItemPreview({ ...state, looseness }, pasted, table).mods.flat().filter(line => /Stun Threshold/.test(line.text))
    const row = state.rows.find(entry => entry.text === '+235 to Stun Threshold')!
    expect(shown(100)).toMatchObject([
      { text: '+10 to Stun Threshold', rows: [row.key], active: true },
      { text: '+225 to Stun Threshold', rows: [row.key], active: true, tier: 2 }
    ])
    for (let looseness = 50; looseness <= 110; looseness += 5) {
      const sum = shown(looseness).reduce((total, line) => total + Number(line.text.match(/\d+/)![0]), 0)
      expect(sum, String(looseness)).toBe(Math.floor(235 * looseness / 100 + 1e-9))
    }
  })

  it('counts the sockets and tells which mods come from them', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    const sockets = (next: ItemEditorState, item?: typeof pasted) => buildItemPreview(next, item).properties.find(line => line.label === 'Sockets')
    expect(sockets(state, pasted)).toEqual({ label: 'Sockets', value: 'sockets', text: '3', sockets: 3, rows: ['item.sockets'], active: false })
    expect(buildItemPreview(state, pasted).mods.flat().filter(line => line.kind === 'rune').map(line => line.text))
      .toEqual(['36% increased Armour, Evasion and Energy Shield', '5% increased maximum Life'])
    // Without a limit nobody knows how many there are.
    const searched = (min?: number) => addRow(emptyEditor(), { ...withRowLimit(labelRow('item', 'sockets'), 'min', min, 100), selected: true })
    expect(sockets(searched(2))).toEqual({ label: 'Sockets', value: 'sockets', text: '2', sockets: 2, rows: ['item.sockets'], active: true })
    expect(sockets(searched())).toEqual({ label: 'Sockets', value: 'sockets', text: '#', rows: ['item.sockets'], active: true })
    expect(sockets(emptyEditor())).toBeUndefined()
  })

  it('links every line with the rows of the editor it belongs to', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    const rowsOf = (next: ItemEditorState, item?: typeof pasted) => {
      const { properties, mods } = buildItemPreview(next, item)
      return Object.fromEntries([...properties, ...mods.flat()].map(line => [line.label ?? line.text.replace(/\d+/, '#'), line.rows]))
    }
    expect(rowsOf(state, pasted)).toMatchObject({
      'Armour': ['property.ar'],
      '+# to maximum Life': ['total.life'],
      // Counts for the sum and for its own total, which is hidden meanwhile.
      '+#% to Cold Resistance': expect.arrayContaining(['total.elementalResistance'])
    })
    // Also what is not searched, so the row finds its dimmed line.
    expect(rowsOf(state, pasted)['+# to Strength']).toEqual(['total.strength'])
    const known = new Set(state.rows.map(row => row.key))
    const linked = buildItemPreview(state, pasted).mods.flat().flatMap(line => line.rows ?? [])
    expect(linked.filter(key => !known.has(key))).toEqual([])
    expect(state.rows.filter(row => row.group === 'mod' && !linked.includes(row.key))).toEqual([])
    expect(rowsOf({ ...state, rows: state.rows.filter(row => row.label !== 'life') }, pasted)['+# to maximum Life']).toEqual([])
    expect(rowsOf(addRow(emptyEditor(), withRowLimit(labelRow('total', 'life'), 'min', 90, 100)))).toEqual({ '+# to maximum Life': ['total.life'] })
  })

  it('can leave out everything that is not searched', () => {
    const { pasted, state } = paste(CHEST_TEXT)
    const full = buildItemPreview(state, pasted)
    expect(hasUnsearched(full)).toBe(true)
    const searched = searchedPreview(full, state)
    expect(hasUnsearched(searched)).toBe(false)
    // The name and the base type are only offered, the search covers the whole class.
    expect(searched).toMatchObject({ name: undefined, baseType: undefined, itemClass: 'Body Armour', rarity: 'rare' })
    expect(lines(searched)).toEqual({
      values: ['Armour: 1398'],
      requirements: [],
      mods: [['+200 to maximum Life', '+31% to Cold Resistance', '+27% to Fire Resistance']]
    })
    expect(searchedPreview(full, { ...state, baseType: 'Soldier Cuirass' })).toMatchObject({ baseType: 'Soldier Cuirass', itemClass: 'Body Armour' })
    expect(searchedPreview(full, { ...state, category: '' }).itemClass).toBe('')
    const corrupted = { ...state, corrupted: 'yes' as const }
    expect(searchedPreview(buildItemPreview(corrupted, pasted), corrupted).corrupted).toEqual({ text: 'Corrupted', active: true })
    expect(hasUnsearched(buildItemPreview(emptyEditor()))).toBe(false)
  })

  it('builds an item from a search by hand', () => {
    expect(lines(buildItemPreview(emptyEditor()))).toEqual({ values: [], requirements: [], mods: [] })
    let state: ItemEditorState = { ...emptyEditor(), category: 'armour.gloves' }
    const add = (text: string, min: number) => {
      state = addRow(state, withRowLimit(statRow(stats.find(stat => stat.text === text)!, state.rows), 'min', min, 100))
    }
    add('# to Armour (Local)', 100)
    add('#% increased Attack Speed', 10)
    add('Adds # to # Fire damage to Attacks', 15)
    state = addRow(state, withRowLimit(labelRow('total', 'elementalResistance'), 'min', 60, 100))
    const preview = buildItemPreview(state)
    expect(preview).toMatchObject({ itemClass: 'Gloves', rarity: 'rare', name: undefined, baseType: undefined })
    expect(lines(preview).mods).toEqual([['+100 to Armour', '10% increased Attack Speed', 'Adds # to # Fire damage to Attacks (average 15)', '+60% total to Elemental Resistances']])
  })

  it('never loses a mod of the example items and changes only their values', () => {
    const plain = (text: string) => text.replace(/\d+(?:\.\d+)?/g, '#')
    for (const [name, text] of Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS })) {
      const { pasted, state } = paste(text)
      const all = { ...state, rows: state.rows.map(row => ({ ...row, selected: true })) }
      const shown = buildItemPreview(all, pasted).mods.flat().map(line => line.text)
      const own = [...pasted.mods.matched, ...pasted.mods.unmatched].map(mod => mod.text)
      expect(shown.map(plain).sort(), name).toEqual(own.map(plain).sort())
      const exact = buildItemPreview({ ...all, looseness: 100 }, pasted).mods.flat().map(line => line.text)
      // GGG compares ranges by their mean, which the search rounds down.
      const single = (line: string) => !/ to \d/.test(line)
      expect(exact.filter(single).sort(), name).toEqual(own.filter(single).sort())
    }
  })

  it('shows an item itself, without a search', () => {
    const table = tierFile as unknown as ModTierTable
    const { pasted } = paste(CHEST_TEXT)
    const preview = itemAsPreview(pasted, table)
    expect(preview).toMatchObject({ rarity: 'rare', name: 'Gloom Hide', baseType: 'Soldier Cuirass', itemClass: 'Body Armour', corrupted: undefined })
    expect(lines(preview)).toEqual({
      values: ['Quality: +20%', 'Armour: 1748', 'Sockets: 3'],
      requirements: ['Requires: Level 65, 121 Str', 'Item Level: 80'],
      mods: [
        ['36% increased Armour, Evasion and Energy Shield', '5% increased maximum Life'],
        ['+250 to maximum Life', '+188 to Armour', '77% increased Armour', '+39% to Cold Resistance', '+32 to Strength', '+34% to Fire Resistance']
      ]
    })
    expect(preview.mods[1]!.map(line => line.tier)).toEqual([1, 5, 4, 2, 1, 3])
    expect(itemAsPreview({ ...pasted, item: { ...pasted.item, corrupted: true } }).corrupted).toEqual({ text: 'Corrupted', active: true })
  })

  it('shows an item with the values of the game and the tiers of the values without quality', () => {
    const table = tierFile as unknown as ModTierTable
    const ring = itemAsPreview(paste(GEAR_ITEMS.qualityRing).pasted, table).mods.flat().map(line => [line.text, line.tier])
    expect(ring).toContainEqual(['+8% to all Elemental Resistances', undefined])
    expect(ring).toContainEqual(['+19% to all Elemental Resistances', 1])
    expect(ring).toContainEqual(['+123 to maximum Life', 1])
  })

  it('shows every mod of an item undimmed, also skills the search does not know', () => {
    for (const [name, text] of Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS })) {
      const { pasted } = paste(text)
      const preview = itemAsPreview(pasted)
      const skills = text.split('\n').filter(line => line.startsWith('Grants Skill: ') && !/Level \d/.test(line))
      expect(hasUnsearched(preview), name).toBe(false)
      expect(preview.mods.flat().map(line => line.text).sort(), name).toEqual([...pasted.mods.matched.map(mod => mod.text), ...pasted.mods.unmatched.map(mod => mod.text), ...skills].sort())
    }
    expect(lines(itemAsPreview(paste(GEAR_ITEMS.magicTarge).pasted)).mods).toEqual([['Grants Skill: Parry', '95% increased Armour and Evasion']])
  })

  it('shows the whole name of magic items and the values of flasks, but only without a search', () => {
    const { pasted, state } = paste(GEAR_ITEMS.magicLifeFlask)
    const preview = itemAsPreview(pasted)
    expect(preview).toMatchObject({ magicName: 'Bubbling Ultimate Life Flask of the Practitioner', baseType: 'Ultimate Life Flask' })
    expect(lines(preview).values).toEqual(['Quality: +20%', 'Recovers 1104 Life over 3 Seconds', 'Consumes 8 of 75 Charges on use'])
    expect(lines(itemAsPreview(paste(GEAR_ITEMS.corruptedJewel).pasted)).values).toEqual(['Limited to: 1'])
    expect(buildItemPreview(state, pasted).magicName).toBeUndefined()
    expect(lines(buildItemPreview(state, pasted)).values).toEqual(['- Quality: +20%'])
  })

  it('lists the sections of the card without empty ones', () => {
    const { pasted } = paste(CHEST_TEXT)
    const preview = itemAsPreview(pasted)
    expect(previewSections(preview)).toEqual([preview.properties, preview.requirements, ...preview.mods])
    expect(previewSections({ ...preview, requirements: [], corrupted: { text: 'Corrupted', active: true } }).at(-1)).toEqual([{ text: 'Corrupted', active: true }])
    expect(previewSections(buildItemPreview(emptyEditor()))).toEqual([])
  })
})
