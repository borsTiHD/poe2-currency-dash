import { useGearTexts } from '~/composables/useGearTexts'
import { gearItemName } from '~/utils/gearPaste'
import type { GearStat, GearStatPart, ReadGear } from '~/utils/gearStats'
import type { EditorRowLabel } from '~/utils/itemEditor'

/** Names and numbers of the sums of the gear. */
export function useGearStatTexts() {
  const { t, locale } = useI18n()
  const { placeName, wishName } = useGearTexts()

  const labelName = (label: EditorRowLabel) => t(`itemEditor.filters.${label}`)

  /** Translated name, or the wording of GGG with `#` for the numbers. */
  const statName = ({ label, statText }: GearStat) => label ? labelName(label) : statText ?? ''

  function valueText({ percent, decimals, statText }: Pick<GearStat, 'percent' | 'decimals' | 'statText'>, { values, limit }: Pick<GearStatPart, 'limit'> & { values: number[] | null }, isShort = false): string {
    if (!values?.length) return t(limit ? 'armoury.sums.openValue' : isShort ? 'armoury.sums.yes' : 'armoury.check.there')
    const format = { maximumFractionDigits: decimals, ...(percent ? { style: 'percent' as const } : {}) }
    const value = values.map(entry => (percent ? entry / 100 : entry).toLocaleString(locale.value, format)).join(statText?.includes('# to #') ? '–' : ' / ')
    if (limit && isShort) return `${limit === 'min' ? '≥' : '≤'} ${value}`
    return limit ? t(limit === 'min' ? 'armoury.check.atLeast' : 'armoury.check.atMost', { value }) : value
  }

  /** The sum, or the single values next to each other when nothing is added up. `isShort` is for narrow columns. */
  function statValue(stat: GearStat, isShort = false): string {
    if (stat.values || stat.parts.length === 1) return valueText(stat, { ...stat, limit: stat.limit ?? stat.parts[0]!.limit }, isShort)
    const parts = stat.parts.some(({ values }) => values.length) ? stat.parts : stat.parts.slice(0, 1)
    return parts.map(part => valueText(stat, part, isShort)).join(' · ')
  }

  function entryName({ pasted, search }: ReadGear): string {
    return pasted ? gearItemName(pasted.item) : search ? wishName(search) : t('armoury.unreadable')
  }

  function sourceName(source: ReadGear): string {
    const place = placeName(source.place)
    return `${source.isWish ? t('armoury.wish.panel', { place }) : place} · ${entryName(source)}`
  }

  return { labelName, statName, valueText, statValue, sourceName }
}
