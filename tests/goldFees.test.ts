import { describe, expect, it } from 'vitest'
import { buildGoldFeeTable, goldFeePerUnit, normalizeGoldFeeName, parseGoldFeePage, sumGoldFees, tradeGoldFee } from '~~/shared/utils/goldFees'
import { knownGoldFeePerUnit, knownTradeGoldFee, goldFeeTableInfo } from '~~/shared/utils/goldFeeTable'
import { normalizeGggItemName } from '~~/shared/utils/gggItems'

const PAGE = [
  '<div><a class="item_currency" href="Divine_Orb"><img alt="CurrencyModValues" /></a></div>',
  '<div class="flex-grow-1"><a class="item_currency" href="Divine_Orb">Divine Orb</a><span>800</span></div>',
  '<div><a href="Mirror_of_Kalandra">Mirror of Kalandra</a><span>25,000</span></div>',
  '<div><a href="Hinekoras_Lock">Hinekora&#39;s Lock</a><span>6,000</span></div>',
  '<div><a href="x">Not a fee</a><span>abc</span></div>'
].join('')

describe('gold fee table', () => {
  it('parses item links followed by the fee', () => {
    expect(parseGoldFeePage(PAGE)).toEqual([
      { name: 'Divine Orb', fee: 800 },
      { name: 'Mirror of Kalandra', fee: 25000 },
      { name: 'Hinekora\'s Lock', fee: 6000 }
    ])
  })

  it('keys fees by normalized name and keeps previous entries', () => {
    const table = buildGoldFeeTable(parseGoldFeePage(PAGE), { previous: { version: 1, generatedAt: '', source: '', fees: { chaosorb: 160, divineorb: 1 } }, generatedAt: 'now' })
    expect(table.fees).toEqual({ chaosorb: 160, divineorb: 800, hinekoraslock: 6000, mirrorofkalandra: 25000 })
    expect(normalizeGoldFeeName('Hinekora\'s Lock')).toBe(normalizeGggItemName('Hinekora\'s Lock'))
  })

  it('charges per unit of the received item, like the game', () => {
    const fees = { divineorb: 800, exaltedorb: 120 }
    expect(goldFeePerUnit('Divine Orb', fees)).toBe(800)
    expect(goldFeePerUnit('Unknown', fees)).toBeNull()
    expect(tradeGoldFee({ give: { name: 'Exalted Orb', amount: 300 }, get: { name: 'Unknown', amount: 1 } }, fees)).toBeNull()
    expect(sumGoldFees([800, 100])).toBe(900)
    expect(sumGoldFees([800, null])).toBeNull()
    expect(sumGoldFees([])).toBeNull()
  })

  it.each([
    ['Chaos Orb', 1, 'Exalted Orb', 19, 160],
    ['Exalted Orb', 19, 'Chaos Orb', 1, 2280],
    ['Chaos Orb', 1, 'Exalted Orb', 25, 160],
    ['Chaos Orb', 10, 'Exalted Orb', 190, 1600],
    ['Orb of Augmentation', 10, 'Exalted Orb', 2, 200],
    ['Exalted Orb', 10, 'Chaos Orb', 90, 1200]
  ])('matches the fee read in the game: %s x%d for %s x%d', (want, wanted, have, given, gold) => {
    expect(knownTradeGoldFee({ give: { name: have, amount: given }, get: { name: want, amount: wanted } })).toBe(gold)
  })

  it('ships a committed table with the main currencies', () => {
    expect(goldFeeTableInfo().count).toBeGreaterThan(100)
    expect(knownGoldFeePerUnit('Divine Orb')).toBe(800)
    expect(knownGoldFeePerUnit('Exalted Orb')).toBe(120)
    expect(knownGoldFeePerUnit('Chaos Orb')).toBe(160)
  })
})
