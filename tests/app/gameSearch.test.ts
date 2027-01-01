import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { buildGameSearch, GAME_SEARCH_MAX_LENGTH, numberPattern } from '~/utils/gameSearch'
import { addRow, editorFromItem, emptyEditor, isStatRow, labelRow, statRow, withRowLimits, type ItemEditorState } from '~/utils/itemEditor'
import { parseItemText } from '~/utils/itemText'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS, TWIN_SWORDS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const ALL_ITEMS = { ...EXAMPLE_ITEMS, ...GEAR_ITEMS }
const stats = listTradeStats(statFile)
const FIRE_DAMAGE = stats.find(stat => /^Adds # to # Fire Damage/i.test(stat.text))!.text
const index = buildTradeStatIndex(statFile)

/** Highlights like the game: every term in quotes has to be in the item text, `!` = must not be. */
function highlights(search: string, item: string): boolean {
  const terms = [...search.matchAll(/"([^"]*)"/g)].map(match => match[1]!)
  return terms.length > 0 && terms.every((term) => {
    const isNot = term.startsWith('!')
    return new RegExp(isNot ? term.slice(1) : term, 'im').test(item) !== isNot
  })
}
function pasted(text: string): ItemEditorState {
  const parsed = parseItemText(text)
  if (!parsed.ok) throw new Error(parsed.problem)
  return editorFromItem(parsed.item, matchItemMods(parsed.item, index), text)
}
function mod(text: string, min?: number, max?: number) {
  const stat = stats.find(entry => entry.text === text)
  if (!stat) throw new Error(`unknown: ${text}`)
  return withRowLimits(statRow(stat, []), min, max, 100)
}
const total = (label: Parameters<typeof labelRow>[1], min?: number, max?: number) => withRowLimits(labelRow('total', label), min, max, 100)
const search = (rows: ItemEditorState['rows'], rest: Partial<ItemEditorState> = {}) =>
  buildGameSearch(rows.reduce((state, row) => addRow(state, { ...row, key: row.group === 'mod' ? `mod.${state.rows.length}` : row.key }), { ...emptyEditor(), ...rest }), stats)

describe('numbers of the search in the game', () => {
  it('finds exactly the numbers from the minimum up', () => {
    for (const min of [1, 5, 9, 10, 28, 35, 80, 99, 100, 140, 199, 200, 1162]) {
      const pattern = new RegExp(`^${numberPattern({ min })}`)
      for (let value = 0; value < 12_000; value++) if (pattern.test(`${value}(1-9)`) !== (value >= min)) throw new Error(`${min}: ${value}`)
    }
  })

  it('finds exactly the numbers of a range', () => {
    for (const [min, max] of [[0, 7], [3, 3], [5, 20], [15, 142], [99, 100], [250, 1999]] as const) {
      const pattern = new RegExp(`^${numberPattern({ min, max })}\\D`)
      for (let value = 0; value < 3000; value++) if (pattern.test(`${value}%`) !== (value >= min && value <= max)) throw new Error(`${min}-${max}: ${value}`)
    }
  })

  it('knows the decimals of the item values', () => {
    for (const [min, max] of [[1.4], [0.85], [5], [undefined, 0.7], [9.99, 10.05]] as Array<[number?, number?]>) {
      const pattern = new RegExp(`^${numberPattern({ min, max }, 2)}${max === undefined ? '' : '\\D'}`)
      for (let value = 0; value < 2500; value++) {
        const isWanted = value >= Math.round((min ?? 0) * 100) && value <= Math.round((max ?? 100) * 100)
        if (pattern.test(`${(value / 100).toFixed(2)}%`) !== isWanted) throw new Error(`${min}-${max}: ${value}`)
      }
    }
  })

  it('stays short', () => {
    expect([30, 35, 100, 250].map(min => numberPattern({ min }))).toEqual(['([3-9]\\d|\\d\\d\\d)', '(3[5-9]|[4-9]\\d|\\d\\d\\d)', '([1-9]\\d\\d|\\d\\d\\d\\d)', '(2[5-9]\\d|[3-9]\\d\\d|\\d\\d\\d\\d)'])
  })
})

describe('search in the game', () => {
  it('builds the text that was tried in the game', () => {
    expect(search([total('life', 30)], { category: 'armour.boots' }).text).toBe('"item class: boots" "^\\+([3-9]\\d|\\d\\d\\d).*maximum life"')
  })

  it('finds every example item with all of its mods, and only that one', () => {
    for (const [name, text] of Object.entries({ ...ALL_ITEMS, ...TWIN_SWORDS })) {
      const state = pasted(text)
      const all = { ...state, rows: state.rows.map(row => ({ ...row, selected: true })) }
      // One mod alone does not reach these sums.
      const single = all.rows.filter(row => row.sources.length > 1).map(row => row.key)
      const wanted = { ...all, rows: all.rows.filter(row => !single.includes(row.key) || row.label === 'elementalResistance') }
      for (const looseness of [50, 80, 100]) {
        // Two thirds of the rows at a time, so the long and the short wording are both used.
        for (const rows of [wanted.rows.slice(0, 2), wanted.rows, ...wanted.rows.map(row => [row])]) {
          const { text: found } = buildGameSearch({ ...wanted, looseness, rows }, stats)
          expect(highlights(found, text), `${name} ${looseness}: ${found}`).toBe(true)
        }
      }
      // The two swords are the same unique, so they find each other.
      const others = Object.values(ALL_ITEMS).filter(other => other !== text)
      expect(others.filter(other => highlights(buildGameSearch(wanted, stats).text, other)), name).toEqual([])
    }
  })

  it('fits the usual selection of the example items', () => {
    for (const [name, text] of Object.entries(ALL_ITEMS)) {
      const found = buildGameSearch(pasted(text), stats)
      expect(found.text.length, `${name}: ${found.text}`).toBeLessThanOrEqual(GAME_SEARCH_MAX_LENGTH)
    }
  })

  it('checks the value of the mod, not the range behind it', () => {
    const { text } = search([mod('#% to Cold Resistance', 30)])
    expect(['+29(26-30)% to Cold Resistance', '+30(26-30)% to Cold Resistance', '+44% to Cold Resistance', '+44% to Fire Resistance'].map(line => highlights(text, line))).toEqual([false, true, true, false])
    const life = search([mod('Gain # Life per enemy killed', 30)])
    expect(['Gain 31(29-40) Life per enemy killed', 'Gain 29(29-40) Life per enemy killed'].map(line => highlights(life.text, line))).toEqual([true, false])
  })

  it('finds a value with a sign that the list of GGG leaves out', () => {
    const parried = (text: string) => {
      const state = pasted(text)
      return buildGameSearch({ ...state, looseness: 100, rows: state.rows.filter(row => row.text?.startsWith('Parried')).map(row => ({ ...row, selected: true })) }, stats).text
    }
    const [one, two] = ['Parried lasts for an additional +1(1-2) second', 'Parried lasts for an additional +2(1-2) seconds']
    expect(TWIN_SWORDS.first).toContain(`\n${one}\n`)
    expect(TWIN_SWORDS.second).toContain(`\n${two}\n`)
    const onSword = (line: string) => `Sanctuary Sword\nGreentusk\nRarity: Unique\n${line}`
    expect([one, two].map(line => highlights(parried(TWIN_SWORDS.first), onSword(line)))).toEqual([true, true])
    expect([one, two].map(line => highlights(parried(TWIN_SWORDS.second), onSword(line)))).toEqual([false, true])
    // Chosen by hand there is only the list to go by.
    expect([one, two].map(line => highlights(search([mod('Parried lasts for an additional # second', 2)]).text, line))).toEqual([false, true])
    expect(['Minions have +13% to all Elemental Resistances', 'Minions have +9(8-12)% to all Elemental Resistances'].map(line => highlights(search([mod('Minions have #% to all Elemental Resistances', 10)]).text, line))).toEqual([true, false])
    expect(search([mod('Gain # Life per enemy killed', 30)]).text).toBe('"gain ([3-9]\\d|\\d\\d\\d).*life per enemy killed"')
  })

  it('finds every mod of the list on a pasted item, with and without a sign', () => {
    for (const stat of stats) {
      const wording = stat.text.replace(/ \((?:Local|Global)\)$/, '')
      if (wording.split('#').length !== 2 || wording.includes('+#')) continue
      for (const value of ['15', '+15']) {
        const line = wording.replace('#', value)
        const row: ItemEditorState['rows'][number] = { ...statRow(stat, []), kind: 'explicit', text: line, statText: stat.text, value: 15 }
        // At the start of a line the sign follows from the words, as the list has no others.
        if (wording.startsWith('#') && value.startsWith('+') !== /^#%? to /.test(wording)) continue
        const { text } = search([withRowLimits(row, 12, undefined, 100)])
        if (!highlights(text, line)) throw new Error(`${line}: ${text}`)
      }
    }
  })

  it('uses the wording of the game for reduced values', () => {
    const { text, deviations } = search([mod('#% increased Attribute Requirements', undefined, -15)])
    expect(['20(15-20)% reduced Attribute Requirements', '10(10-14)% reduced Attribute Requirements', '20% increased Attribute Requirements'].map(line => highlights(text, line))).toEqual([true, false, false])
    expect(deviations).toEqual([])
  })

  it('shortens the wording only when it has to, and keeps it unmistakable', () => {
    const rows = ['# to maximum Life', '#% to Cold Resistance', '#% to Fire Resistance', '#% to Lightning Resistance', '#% increased Movement Speed', '#% increased Rarity of Items found', '#% increased Evasion Rating (Local)'].map(text => mod(text, 25))
    expect(search(rows.slice(0, 2)).text).toContain('to maximum life')
    const { text, tooLong } = search(rows)
    expect(tooLong).toBe(false)
    expect(text).not.toContain('to maximum life')
    const item = ['+25 to maximum Life', '+25% to Cold Resistance', '+25% to Fire Resistance', '+25% to Lightning Resistance', '25% increased Movement Speed', '25% increased Rarity of Items found', '25% increased Evasion Rating']
    expect(highlights(text, item.join('\n'))).toBe(true)
    item.forEach((_, i) => expect(highlights(text, item.filter((_, at) => at !== i).join('\n')), `${item[i]}: ${text}`).toBe(false))
  })

  it('keeps enough of a mod without a value to not find it in a name', () => {
    const state = pasted(EXAMPLE_ITEMS.boots)
    const { text } = buildGameSearch({ ...state, rows: state.rows.map(row => ({ ...row, selected: true })) }, stats)
    const part = [...text.matchAll(/"([^"]*)"/g)].map(match => match[1]!).find(term => 'drop blood ground while moving, dealing'.includes(term))
    expect(part?.length).toBeGreaterThanOrEqual(8)
  })

  it('names what the game cannot search', () => {
    const { text, deviations } = search([
      withRowLimits(labelRow('property', 'pdps'), 300, undefined, 100),
      withRowLimits(labelRow('item', 'sockets'), 2, undefined, 100),
      total('elementalResistance', 100),
      total('life', 80),
      mod(FIRE_DAMAGE, 40)
    ])
    expect(deviations.map(({ kind, rows }) => [kind, rows.map(row => row.label ?? row.text)])).toEqual([
      ['omitted', ['pdps', 'sockets']],
      ['unchecked', ['elementalResistance', FIRE_DAMAGE]],
      ['single', ['life']]
    ])
    expect(highlights(text, 'Adds 10(5-12) to 20(18-22) Fire Damage\n+30(26-30)% to Fire Resistance\n+90(85-99) to maximum Life')).toBe(true)
    expect(search([withRowLimits(labelRow('property', 'pdps'), 300, undefined, 100)]).text).toBe('')
  })

  it('asks for the value before quality, which the searched text names', () => {
    const state = pasted(EXAMPLE_ITEMS.ring)
    const life = state.rows.filter(row => row.label === 'life')
    const { text, deviations } = buildGameSearch({ ...state, rows: life }, stats)
    expect(['+100(100-119) to maximum Life', '+99(85-99) to maximum Life'].map(line => highlights(text, `Item Class: Rings\nRarity: Rare\n${line}`))).toEqual([true, false])
    expect(deviations.map(({ kind, rows }) => [kind, rows.map(row => row.label)])).toEqual([['single', ['life']], ['quality', ['life']]])
    expect(buildGameSearch({ ...state, rows: life.map(row => ({ ...row, min: undefined })) }, stats).deviations).toEqual([])
  })

  it('says that a mod the item has twice has to reach the sum on its own', () => {
    const state = pasted(GEAR_ITEMS.rareTarge)
    const { deviations } = buildGameSearch({ ...state, rows: state.rows.filter(row => row.sources.length > 1) }, stats)
    expect(deviations.map(({ kind, rows }) => [kind, rows.map(row => row.text)])).toEqual([['single', ['+235 to Stun Threshold']]])
  })

  it('asks for one or for all of the mods', () => {
    const rows = [total('life', 80), mod('#% increased Movement Speed', 30), mod('# to Spirit', 20)]
    const one = search(rows, { minMatches: 1, category: 'armour.boots' })
    expect(one.needsAll).toBe(false)
    expect(highlights(one.text, 'Item Class: Boots\n30% increased Movement Speed')).toBe(true)
    expect(highlights(one.text, 'Item Class: Boots\n25% increased Movement Speed')).toBe(false)
    expect(search(rows, { minMatches: 2 }).needsAll).toBe(true)
  })

  it('takes over the item itself', () => {
    expect(search([withRowLimits(labelRow('item', 'ilvl'), 82, undefined, 100)], { baseType: 'Heavy Belt', category: 'accessory.belt', rarity: 'normal' }).text).toBe('"heavy belt" "rarity: normal" "item level: (8[2-9]|9\\d|\\d\\d\\d)"')
    expect(search([], { name: 'Atziri\'s "Disdain"', rarity: 'unique', corrupted: 'no' }).text).toBe('"atziri\'s disdain" "rarity: unique" "!^corrupted"')
    expect(search([]).text).toBe('')
    const unique = search([], { rarity: 'nonunique' }).text
    expect(['Rarity: Rare', 'Rarity: Unique'].map(line => highlights(unique, line))).toEqual([true, false])
  })

  it('writes a valid text for every mod of the list', () => {
    for (const stat of stats) {
      const row = withRowLimits(statRow(stat, []), 12, undefined, 100)
      const { text } = search([row])
      if (!isStatRow(row) || !text) throw new Error(stat.text)
      const line = stat.text.replace(/ \((?:Local|Global)\)$/, '').replace(/(?<!\+)#(?=%? to )/, '+#').replace(/#/g, '15')
      if (!highlights(text, line)) throw new Error(`${stat.text}: ${text}`)
    }
  })
})
