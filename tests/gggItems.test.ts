import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  artPathFromDds,
  buildGggItemMap,
  collectExchangeItemIds,
  completedExchangeHours,
  matchGggItemsToLines,
  normalizeGggItemName,
  type GggItemMap,
  type GggLineCandidate
} from '../shared/utils/gggItems'

const DIVINE = 'Metadata/Items/Currency/CurrencyModValues'
const CHAOS = 'Metadata/Items/Currency/CurrencyRerollRare'
const EXALTED = 'Metadata/Items/Currency/CurrencyAddModToRare'

describe('gggItems helpers', () => {
  it('normalizes names and art paths', () => {
    expect(normalizeGggItemName('Uncut Skill Gem (Level 20)')).toBe('uncutskillgemlevel20')
    expect(normalizeGggItemName('The Runefather\'s Alloy')).toBe('therunefathersalloy')
    expect(artPathFromDds('Art/2DItems/Currency/CurrencyModValues.dds')).toBe('2DItems/Currency/CurrencyModValues')
    expect(artPathFromDds(undefined)).toBeUndefined()
    expect(artPathFromDds('')).toBeUndefined()
  })

  it('collects metadata ids from all markets and skips malformed entries', () => {
    const ids = collectExchangeItemIds({
      next_change_id: 1,
      markets: [
        { league: 'A', market_pair: [CHAOS, DIVINE] },
        { league: 'B', market_pair: [DIVINE, EXALTED] },
        { league: 'C', market_pair: 'broken' },
        { league: 'D', market_pair: [42, 'not-metadata'] },
        null
      ]
    })
    expect([...ids].sort()).toEqual([EXALTED, DIVINE, CHAOS].sort())
    expect(collectExchangeItemIds({ markets: undefined }).size).toBe(0)
  })

  it('only returns completed hours, newest first', () => {
    const now = Date.UTC(2026, 11, 20, 14, 37, 33)
    expect(completedExchangeHours(now, 2)).toEqual([
      Date.UTC(2026, 11, 20, 13) / 1000,
      Date.UTC(2026, 11, 20, 12) / 1000
    ])
  })

  it('builds a sorted map, keeps previous entries and reports unnamed ids', () => {
    const previous: GggItemMap = {
      version: 1,
      generatedAt: '2026-12-01T00:00:00.000Z',
      source: { baseItems: 'old', firstExchangeHour: 100, lastExchangeHour: 200 },
      items: { 'Metadata/Items/Old': { name: 'Old Item' } }
    }
    const result = buildGggItemMap({
      baseItems: {
        [DIVINE]: { name: 'Divine Orb', visual_identity: { dds_file: 'Art/2DItems/Currency/CurrencyModValues.dds' } },
        [CHAOS]: { name: ' Chaos Orb ' },
        'Metadata/Items/Blank': { name: '' }
      },
      exchangeIds: [DIVINE, CHAOS, 'Metadata/Items/Blank', 'Metadata/Items/Unknown'],
      previous,
      baseItemsSource: 'repoe',
      exchangeHours: [300, 50],
      generatedAt: '2026-12-20T00:00:00.000Z'
    })
    expect(Object.keys(result.map.items)).toEqual([DIVINE, CHAOS, 'Metadata/Items/Old'].sort())
    expect(result.map.items[DIVINE]).toEqual({ name: 'Divine Orb', art: '2DItems/Currency/CurrencyModValues' })
    expect(result.map.items[CHAOS]).toEqual({ name: 'Chaos Orb' })
    expect(result.map.items['Metadata/Items/Old']).toEqual({ name: 'Old Item' })
    expect(result.added).toEqual([DIVINE, CHAOS].sort())
    expect(result.unnamed).toEqual(['Metadata/Items/Blank', 'Metadata/Items/Unknown'])
    expect(result.map.source).toEqual({ baseItems: 'repoe', firstExchangeHour: 50, lastExchangeHour: 300 })
  })

  it('matches provider lines by normalized name and skips ambiguous names', () => {
    const match = matchGggItemsToLines(
      {
        [DIVINE]: { name: 'Divine Orb' },
        [CHAOS]: { name: 'Chaos Orb' },
        [EXALTED]: { name: 'Exalted Orb' },
        'Metadata/Items/A': { name: 'Twin' },
        'Metadata/Items/B': { name: 'twin' }
      },
      [
        { id: 'divine', name: 'divine orb' },
        { id: 'chaos', name: 'Chaos Orb' },
        { id: 'chaos', name: 'Chaos Orb' },
        { id: 'twin', name: 'Twin' }
      ]
    )
    expect(match.lineIdByMetadataId).toEqual({ [DIVINE]: 'divine', [CHAOS]: 'chaos' })
    expect(match.unmatchedMetadataIds).toEqual([EXALTED, 'Metadata/Items/A', 'Metadata/Items/B'].sort())
    expect(match.ambiguousNames).toEqual(['Twin'])
  })
})

describe('retired exchange items', () => {
  it('leaves the name to the item that is traded today', () => {
    const name = 'Ancient Crisis Fragment'
    const match = matchGggItemsToLines(
      { 'Metadata/Items/Pinnacle/BurningMonolithKey1': { name }, 'Metadata/Items/Pinnacle/PinnacleKey1': { name } },
      [{ id: 'ancient-crisis-fragment', name }]
    )
    expect(match.lineIdByMetadataId).toEqual({ 'Metadata/Items/Pinnacle/BurningMonolithKey1': 'ancient-crisis-fragment' })
    expect(match.ambiguousNames).toEqual([])
  })
})

describe('committed GGG item map', () => {
  const map = JSON.parse(readFileSync(resolve(__dirname, '../shared/data/gggItems.json'), 'utf8')) as GggItemMap
  const fixtureDir = resolve(__dirname, '../app/demo/fixture')
  const lines: GggLineCandidate[] = readdirSync(fixtureDir)
    .filter(file => file.endsWith('.json') && file !== 'index.json' && !file.startsWith('Unique'))
    .flatMap(file => (JSON.parse(readFileSync(resolve(fixtureDir, file), 'utf8')).lines ?? []) as GggLineCandidate[])

  it('has the expected shape', () => {
    expect(map.version).toBe(1)
    expect(Object.keys(map.items).length).toBeGreaterThan(500)
    expect(Object.keys(map.items)).toEqual(Object.keys(map.items).slice().sort())
    for (const [id, entry] of Object.entries(map.items)) {
      expect(id.startsWith('Metadata/')).toBe(true)
      expect(entry.name.trim()).toBe(entry.name)
      expect(entry.name.length).toBeGreaterThan(0)
    }
  })

  it('maps the typical currencies to their provider ids', () => {
    const match = matchGggItemsToLines(map.items, lines)
    expect(match.lineIdByMetadataId[DIVINE]).toBe('divine')
    expect(match.lineIdByMetadataId[CHAOS]).toBe('chaos')
    expect(match.lineIdByMetadataId[EXALTED]).toBe('exalted')
  })

  it('covers most exchange lines of the demo fixture', () => {
    const match = matchGggItemsToLines(map.items, lines)
    const matchedLineIds = new Set(Object.values(match.lineIdByMetadataId))
    const uniqueLineIds = new Set(lines.map(line => line.id))
    expect(matchedLineIds.size / uniqueLineIds.size).toBeGreaterThan(0.9)
  })
})
