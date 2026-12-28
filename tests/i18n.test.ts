import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

type Tree = { [key: string]: string | Tree }

function loadLocale(code: string): Tree {
  const path = fileURLToPath(new URL(`../i18n/locales/${code}.json`, import.meta.url))
  return JSON.parse(readFileSync(path, 'utf8')) as Tree
}

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(tree)) {
    const fullKey = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out[fullKey] = value
    else Object.assign(out, flatten(value, fullKey))
  }
  return out
}

function placeholders(value: string): string[] {
  return Array.from(value.matchAll(/\{(\w+)\}/g), match => match[1]!).sort()
}

describe('i18n locale files', () => {
  const en = flatten(loadLocale('en'))
  const de = flatten(loadLocale('de'))

  it('has identical message keys in all locales', () => {
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort())
  })

  it('names the terms of the game in their English wording, too', () => {
    const letters = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '')
    const terms = [
      ...Object.keys(en).filter(key => /^(?:itemEditor\.filters|itemEditor\.corrupted|tradeSearch\.rarities)\.(?!any$)/.test(key)),
      'itemEditor.corruptedLabel', 'itemEditor.itemClass', 'tradeSearch.baseType', 'tradeSearch.rarity'
    ]
    for (const key of terms) {
      expect(letters(de[key]!) === letters(en[key]!) || de[key]!.endsWith(` (${en[key]})`), key).toBe(true)
    }
    for (const kind of ['enchant', 'crafted', 'fractured', 'desecrated', 'skill', 'relic']) {
      expect(de[`itemEditor.kinds.${kind}`]).toMatch(new RegExp(` / ${en[`itemEditor.kinds.${kind}`]}$`))
    }
  })

  it('explains every group and kind of mod of the item editor', () => {
    const idsOf = (prefix: string) => Object.keys(en).filter(key => key.startsWith(prefix)).map(key => key.slice(prefix.length))
    expect(idsOf('itemEditor.glossary.kinds.').sort()).toEqual(idsOf('itemEditor.kinds.').sort())
    expect(idsOf('itemEditor.glossary.groups.').sort()).toEqual(idsOf('itemEditor.groups.').sort())
  })

  it('has non-empty translations and matching interpolation placeholders', () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), `en:${key}`).not.toBe('')
      expect(de[key]?.trim(), `de:${key}`).not.toBe('')
      expect(placeholders(de[key] ?? ''), `placeholders for ${key}`).toEqual(placeholders(value))
    }
  })

  it('contains the language labels and common translation groups', () => {
    expect(en['languages.en']).toBeTruthy()
    expect(en['languages.de']).toBeTruthy()
    expect(de['languages.de']).toBeTruthy()
    expect(Object.keys(en).some(key => key.startsWith('tradeSearch.'))).toBe(true)
    expect(Object.keys(en).some(key => key.startsWith('chart.'))).toBe(true)
  })
})
