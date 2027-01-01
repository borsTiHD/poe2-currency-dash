import { describe, expect, it } from 'vitest'
import statFile from '~~/shared/data/tradeStats.json'
import { validateTrackedItem } from '~~/shared/utils/trackedItems'
import { buildTradeSearchBody } from '~~/shared/utils/tradeQuery'
import { buildTradeStatIndex } from '~~/shared/utils/tradeStats'
import { buildEditorQuery, editorFromItem, type ItemEditorState } from '~/utils/itemEditor'
import { editorFromHash, editorToHash } from '~/utils/itemEditorLink'
import { parseItemText } from '~/utils/itemText'
import { toTrackedItem, trackedItemToForm } from '~/utils/trackedItemForm'
import { buildTradeLink } from '~/utils/tradeLink'
import { editorFromTradeQuery, isTradeLink, readTradeLink } from '~/utils/tradeLinkImport'
import { listTradeStats, matchItemMods } from '~/utils/tradeStatMatch'
import { GEAR_ITEMS } from './gearTexts'
import { EXAMPLE_ITEMS } from './itemTexts'

const stats = listTradeStats(statFile)
const LONG_LINK = 'https://pathofexile2.com/trade/search/poe2/Conquerors%20of%20Wraeclast/H4sIAAAAAAAACnWQ4WrDMAyE3-V-h-DaMWn8KqMEN9GGwYmDLY-V4HcfWQpNCdMfnRCfDt2KxJZzglkRFnZhhkGiIUd794RS_e0TzMcKfiwEAzuPqPDpPFPcF26EAf0s3g2O6w3olew61bSiUajwbX2mzWFyM8ylEaVUT2pJlMdQ763nwNb35GmieVORkkts54HOV8T1deXdW0ottFKtbk-U0v9BF9lcdSeEODGdLOVWboeX9yj6w3yQg2X6CvHxlqiNU8ixvofACWWrXxu0dfN5AQAA'
const LIFE = 'explicit.stat_3299347043'
const SPEED = 'explicit.stat_2250533757'

const rowsOf = (state: ItemEditorState) => state.rows.map(row => [row.selected ? '' : '-', row.label ?? row.text, row.min, row.max])
const read = (query: Record<string, unknown>) => editorFromTradeQuery(query, stats)
const group = (type: string, ids: string[], value?: unknown) => ({ type, filters: ids.map(id => ({ id, value: { min: 10 } })), ...(value ? { value } : {}) })

describe('links of GGG Trade', () => {
  it('reads the whole search of a long link', async () => {
    const link = await readTradeLink(LONG_LINK)
    if (!link.ok) throw new Error(link.problem)
    const { state, skipped, unselectedGroups } = read(link.query)
    expect(rowsOf(state)).toEqual([
      ['', '# to maximum Life', 140, undefined],
      ['', 'elementalResistance', 108, undefined],
      ['', '#% increased Movement Speed', 35, undefined],
      ['', '#% increased Evasion Rating (Local)', 92, undefined]
    ])
    expect(state).toMatchObject({ category: 'armour.boots', rarity: 'any', corrupted: 'any', looseness: 100, minMatches: 0 })
    expect([skipped, unselectedGroups]).toEqual([[], false])
    // The editor asks GGG for exactly the same again.
    expect(buildEditorQuery(state)).toEqual(link.query)
    // Also after a reload of the page or on the way to the admin area, and as a tracked item.
    expect(buildEditorQuery(editorFromHash(editorToHash(state), { stats, index: buildTradeStatIndex(statFile) })!)).toEqual(link.query)
    const form = { ...trackedItemToForm(), id: 'boots', label: 'Boots' }
    const { profile, errors } = validateTrackedItem(toTrackedItem(state, form))
    expect(errors).toEqual({})
    expect(buildTradeSearchBody(profile).query).toEqual(link.query)
  })

  it('reads the links this app makes for every example item', async () => {
    const index = buildTradeStatIndex(statFile)
    for (const [name, text] of Object.entries({ ...EXAMPLE_ITEMS, ...GEAR_ITEMS })) {
      const parsed = parseItemText(text)
      if (!parsed.ok) throw new Error(parsed.problem)
      const query = buildEditorQuery(editorFromItem(parsed.item, matchItemMods(parsed.item, index)))
      const link = await readTradeLink(await buildTradeLink('Standard', query))
      if (!link.ok) throw new Error(`${name}: ${link.problem}`)
      const { state, skipped, unselectedGroups } = read(link.query)
      expect([skipped, unselectedGroups], name).toEqual([[], false])
      expect(buildEditorQuery(state), name).toEqual(query)
    }
  })

  it('reads links with the search as plain text', async () => {
    const query = { type: 'Heavy Belt', stats: [group('and', [LIFE])] }
    for (const q of [{ query, sort: { price: 'asc' } }, query]) {
      const link = `https://www.pathofexile.com/trade2/search/poe2/Standard?q=${encodeURIComponent(JSON.stringify(q))}`
      expect(await readTradeLink(link)).toEqual({ ok: true, query })
    }
  })

  it('says why a link cannot be read', async () => {
    const problemOf = async (link: string) => {
      const result = await readTradeLink(link)
      return result.ok ? null : result.problem
    }
    expect(await problemOf('https://www.pathofexile.com/trade2/search/poe2/Standard/J6vKbGYiE')).toBe('savedSearch')
    expect(await problemOf('https://www.pathofexile.com/trade/search/Standard/J6vKbGYiE')).toBe('otherGame')
    expect(await problemOf(LONG_LINK.slice(0, -40))).toBe('brokenLink')
    expect(await problemOf('https://www.pathofexile.com/trade2/search/poe2/Standard')).toBe('brokenLink')
    expect(await problemOf('https://www.pathofexile.com/trade2/search/poe2/Standard?q={}')).toBe('brokenLink')
    // Small in the link, huge when unpacked.
    expect(await problemOf(await buildTradeLink('Standard', { term: 'a'.repeat(200_000) }))).toBe('brokenLink')
  })

  it('only takes addresses of the trade site for links', () => {
    expect([LONG_LINK, ` ${LONG_LINK}\n`, 'www.pathofexile.com/trade2/search/poe2/Standard/abc', 'https://de.pathofexile.com/trade2/search/poe2/Standard/abc'].map(isTradeLink)).toEqual([true, true, true, true])
    expect(['', 'Item Class: Boots', 'https://pathofexile.com.evil.example/trade2/search/poe2/x', 'https://notpathofexile.com/trade2/search', 'https://www.pathofexile.com/forum'].map(isTradeLink)).toEqual([false, false, false, false, false])
  })

  it('takes over values, names and groups the editor knows', () => {
    const { state, skipped } = read({
      status: { option: 'securable' },
      name: 'Headhunter',
      type: { option: 'Heavy Belt', discriminator: 'x' },
      stats: [group('count', [LIFE, SPEED, 'explicit.stat_124859000'], { min: 2 })],
      filters: {
        type_filters: { filters: { ilvl: { min: 82 }, quality: { max: 20 } } },
        equipment_filters: { filters: { ev: { min: 300 }, rune_sockets: { min: 2 } } },
        misc_filters: { filters: { corrupted: { option: 'false' } } },
        req_filters: { disabled: true, filters: { lvl: { max: 60 } } }
      }
    })
    expect(state).toMatchObject({ name: 'Headhunter', baseType: 'Heavy Belt', rarity: 'unique', corrupted: 'no', minMatches: 2 })
    expect(rowsOf(state)).toEqual([
      ['', 'ilvl', 82, undefined],
      ['', 'quality', undefined, 20],
      ['', 'ev', 300, undefined],
      ['', 'sockets', 2, undefined],
      ['', '# to maximum Life', 10, undefined],
      ['', '#% increased Movement Speed', 10, undefined],
      ['', '#% increased Evasion Rating (Local)', 10, undefined]
    ])
    expect(skipped).toEqual([])
  })

  it('names what it leaves out instead of changing the search silently', () => {
    const { state, skipped, unselectedGroups } = read({
      status: { option: 'online' },
      stats: [
        group('and', [LIFE]),
        group('count', [SPEED, 'explicit.stat_124859000'], { min: 1 }),
        group('not', ['explicit.stat_1671376347']),
        { type: 'and', filters: [{ id: 'pseudo.pseudo_total_resistance', value: { min: 90 } }, { id: 'broken id' }, { id: LIFE, value: { min: 5 }, disabled: true }] }
      ],
      filters: {
        type_filters: { filters: { category: { option: 'weapon' } } },
        req_filters: { filters: { lvl: { max: 60 } } },
        trade_filters: { filters: { price: { max: 5, option: 'divine' } } }
      }
    })
    expect(rowsOf(state)).toEqual([
      ['', '# to maximum Life', 10, undefined],
      ['-', '#% increased Movement Speed', 10, undefined],
      ['-', '#% increased Evasion Rating (Local)', 10, undefined]
    ])
    expect(unselectedGroups).toBe(true)
    expect(skipped).toEqual([
      { part: 'status', names: ['online'] },
      { part: 'type', names: ['category: weapon'] },
      { part: 'requirements', names: ['lvl ≤ 60'] },
      { part: 'trade', names: ['price: divine ≤ 5'] },
      { part: 'not', names: ['#% to Lightning Resistance'] },
      { part: 'mods', names: ['total resistance', 'broken id'] }
    ])
  })

  it('takes over both conditions for one modifier', () => {
    const query = { stats: [{ type: 'and', filters: [{ id: LIFE, value: { min: 10 } }, { id: LIFE, value: { min: 90 } }] }] }
    const { state, skipped } = read(query)
    expect(rowsOf(state).map(([, , min]) => min)).toEqual([10, 90])
    expect(skipped).toEqual([])
    expect(buildEditorQuery(state)).toMatchObject(query)
  })

  it('survives anything that is not a search', () => {
    for (const query of [{ stats: 'x' }, { stats: [null, { filters: [null, 5] }], filters: [] }, { filters: { type_filters: null }, name: 5 }]) {
      expect(read(query as Record<string, unknown>).state.rows).toEqual([])
    }
  })
})
