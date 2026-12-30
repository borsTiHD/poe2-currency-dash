import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import gggItems from '~~/shared/data/gggItems.json'
import { buildItemIconArt, itemIconName } from '~~/shared/utils/itemIcons'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { itemIconUrl, setItemIconAddress, setItemIconBase } from '~/utils/itemIcon'

const DIVINE = TYPICAL_CURRENCY_META.divine.image
const GGG = 'https://web.poecdn.com/gen/image/abc/def/Belt09.png'

describe('item icons', () => {
  afterEach(() => setItemIconBase('/'))

  it('never shows an address of poe.ninja, which refuses its pictures on other websites', () => {
    expect(itemIconUrl(DIVINE)).toBe('/api/item-art?icon=currencymodvalues')
    setItemIconBase('/dash/')
    expect(itemIconUrl(DIVINE)).toBe('/dash/api/item-art?icon=currencymodvalues')
    setItemIconAddress(() => undefined)
    expect(itemIconUrl(DIVINE)).toBeUndefined()
  })

  it('keeps every other address', () => {
    expect(itemIconUrl(GGG)).toBe(GGG)
    expect(itemIconUrl(undefined)).toBeUndefined()
    expect(itemIconUrl('')).toBeUndefined()
    expect(itemIconName('https://evil.example/https://assets.poe.ninja/poe2/items/a/b.webp')).toBeUndefined()
  })

  it('has a picture for the main currencies and every icon of the demo data', () => {
    const art = buildItemIconArt(gggItems)
    const folder = 'app/demo/fixture'
    const demo = readdirSync(folder).filter(file => file.endsWith('.json'))
      .flatMap(file => readFileSync(`${folder}/${file}`, 'utf8').match(/https:\/\/assets\.poe\.ninja\/[^"]+/g) ?? [])
    expect(demo.length).toBeGreaterThan(500)
    const missing = [...Object.values(TYPICAL_CURRENCY_META).map(({ image }) => image), ...demo].filter(image => !art.has(itemIconName(image) ?? ''))
    expect(missing).toEqual([])
  })

  it('tells all pictures apart by their file name', () => {
    const paths = new Set(Object.values(gggItems.items).map(item => 'art' in item ? item.art : undefined).filter(Boolean))
    expect(buildItemIconArt(gggItems).size).toBe(paths.size)
  })
})
