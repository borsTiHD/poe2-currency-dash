import { useGearTexts } from '~/composables/useGearTexts'
import { gearItemName } from '~/utils/gearPaste'
import type { GearStatDelta } from '~/utils/gearCompare'
import type { GearStat, GearStatGap, GearStatPart, ReadGear } from '~/utils/gearStats'
import type { EditorRowLabel } from '~/utils/itemEditor'
import type { ItemRequirement } from '~/utils/itemText'

/** Names and numbers of the sums of the gear. */
export function useGearStatTexts() {
  const { t, locale } = useI18n()
  const { placeName, wishName } = useGearTexts()

  const labelName = (label: EditorRowLabel) => t(`itemEditor.filters.${label}`)

  const needName = (requirement: ItemRequirement) => requirement === 'level' ? t('armoury.needs.level') : labelName(requirement)

  /** Translated name, or the wording of GGG with `#` for the numbers. */
  const statName = ({ label, statText }: GearStat) => label ? labelName(label) : statText ?? ''

  function numbersText({ percent, decimals, statText }: Pick<GearStat, 'percent' | 'decimals' | 'statText'>, values: number[], signed = false): string {
    const format = { maximumFractionDigits: decimals, ...(percent ? { style: 'percent' as const } : {}), ...(signed ? { signDisplay: 'exceptZero' as const } : {}) }
    return values.map(entry => (percent ? entry / 100 : entry).toLocaleString(locale.value, format)).join(statText?.includes('# to #') && !signed ? '–' : ' / ')
  }
  const withSign = (value: string, limit: 'min' | 'max') => `${limit === 'min' ? '≥' : '≤'} ${value}`

  function valueText(stat: Pick<GearStat, 'percent' | 'decimals' | 'statText'>, { values, limit }: Pick<GearStatPart, 'limit'> & { values: number[] | null }, isShort = false): string {
    if (!values?.length) return t(limit ? 'armoury.sums.openValue' : isShort ? 'armoury.sums.yes' : 'armoury.check.there')
    const value = numbersText(stat, values)
    if (limit && isShort) return withSign(value, limit)
    return limit ? t(limit === 'min' ? 'armoury.check.atLeast' : 'armoury.check.atMost', { value }) : value
  }

  /** The sum, or the single values next to each other when nothing is added up. `isShort` is for narrow columns. */
  function statValue(stat: GearStat, isShort = false): string {
    if (stat.values || stat.parts.length === 1) return valueText(stat, { ...stat, limit: stat.limit ?? stat.parts[0]!.limit }, isShort)
    const parts = stat.parts.some(({ values }) => values.length) ? stat.parts : stat.parts.slice(0, 1)
    return parts.map(part => valueText(stat, part, isShort)).join(' · ')
  }

  /** How much more or less it is. */
  function deltaText(stat: GearStat, { values, limit }: GearStatDelta): string {
    const value = numbersText(stat, values, true)
    return limit ? withSign(value, limit) : value
  }

  /** One side of a comparison. Lines without a number are only there or not. */
  function statCell(stat?: GearStat): { text: string, class: string } {
    return stat ? { text: statValue(stat, true), class: 'text-highlighted' } : { text: '–', class: 'text-muted' }
  }

  function entryName({ pasted, search }: ReadGear): string {
    return pasted ? gearItemName(pasted.item) : search ? wishName(search) : t('armoury.unreadable')
  }

  function sourceName(source: ReadGear): string {
    const place = placeName(source.place)
    return `${source.isWish ? t('armoury.wish.panel', { place }) : place} · ${entryName(source)}`
  }

  /** What is missing in a sum, and why. */
  function gapText(gap: GearStatGap): string {
    const name = sourceName(gap.source)
    if (gap.kind === 'lines') return t('armoury.sums.gaps.lines', { name, lines: gap.lines.join(' · ') })
    if (gap.kind === 'someOf') return t('armoury.sums.gaps.someOf', { name, count: gap.count })
    if (gap.kind === 'sumOnly') return t(`armoury.sums.gaps.${gap.label}`, { name })
    return t(`armoury.sums.gaps.${gap.kind}`, { name })
  }

  return { labelName, needName, statName, valueText, statValue, statCell, deltaText, entryName, sourceName, gapText }
}
