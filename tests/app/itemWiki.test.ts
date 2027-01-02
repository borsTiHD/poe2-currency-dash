import { describe, expect, it } from 'vitest'
import { itemWikiUrl } from '~/utils/itemWiki'

describe('itemWikiUrl', () => {
  it.each([
    ['Forgemarks', 'Eternal Gold', 'https://www.poe2wiki.net/wiki/Eternal_Gold'],
    ['Currency', 'Mirror of Kalandra', 'https://www.poe2wiki.net/wiki/Mirror_of_Kalandra'],
    ['Currency', 'Vaal Blacksmith\'s Infuser', 'https://www.poe2wiki.net/wiki/Vaal_Blacksmith%27s_Infuser'],
    ['LineageSupportGems', 'Vorana\'s Siege', 'https://www.poe2wiki.net/wiki/Vorana%27s_Siege'],
    ['UniqueWeapons', 'Mjölner', 'https://www.poe2wiki.net/wiki/Mj%C3%B6lner']
  ] as const)('links %s %s by its name', (type, name, url) => {
    expect(itemWikiUrl(type, name)).toBe(url)
  })

  it('leaves out the level of uncut gems', () => {
    expect(itemWikiUrl('UncutGems', 'Uncut Skill Gem (Level 19)')).toBe('https://www.poe2wiki.net/wiki/Uncut_Skill_Gem')
    expect(itemWikiUrl('UncutGems', 'Uncut Support Gem (Level 5)')).toBe('https://www.poe2wiki.net/wiki/Uncut_Support_Gem')
  })

  it('links the item and not the area of the same name', () => {
    expect(itemWikiUrl('Fragments', 'Simulacrum')).toBe('https://www.poe2wiki.net/wiki/Simulacrum_(map_fragment)')
  })

  it('has no link for tracked items and without a name', () => {
    expect(itemWikiUrl('TrackedItems', 'Mirror of Kalandra')).toBeNull()
    expect(itemWikiUrl('Currency', undefined)).toBeNull()
    expect(itemWikiUrl('Currency', ' ')).toBeNull()
  })
})
