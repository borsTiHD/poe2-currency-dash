import { useGearTexts } from '~/composables/useGearTexts'
import { gearItemName } from '~/utils/gearPaste'
import type { GearStatDelta } from '~/utils/gearCompare'
import type { AttributeNote, NeedShortage, RequirementRow, SetUnusableItem } from '~/utils/gearAttributes'
import { WEAPON_SET_NAMES } from '~/utils/gearSlots'
import type { GearStat, GearStatGap, GearStatPart, ReadGear } from '~/utils/gearStats'
import type { EditorRowLabel } from '~/utils/itemEditor'
import type { ItemRequirement } from '~/utils/itemText'

/** Names and numbers of the sums of the gear. */
export function useGearStatTexts() {
  const { t, locale } = useI18n()
  const { placeName, wishName } = useGearTexts()

  const labelName = (label: EditorRowLabel) => t(`itemEditor.filters.${label}`)

  /** `Feuerresistenz gesamt (Total fire resistance)` as name and English wording, which is missing in English. */
  const labelParts = (label: EditorRowLabel) => {
    const [, name = '', english] = labelName(label).match(/^(.*?)(?: (\(.*\)))?$/) ?? []
    return { name, english }
  }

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

  const wholeText = (value: number, limit?: 'min') => limit ? withSign(value.toLocaleString(locale.value), limit) : value.toLocaleString(locale.value)

  /** Where an attribute comes from; a level has no parts. */
  function givenText({ requirement, gear, limit, bonus, rest }: RequirementRow): string | undefined {
    if (requirement === 'level') return undefined
    return [
      gear || limit ? t('armoury.needs.given', { value: wholeText(gear, limit) }) : t('armoury.needs.givenNothing'),
      ...(bonus ? [t('armoury.needs.tattoo', { value: wholeText(bonus) })] : []),
      ...(rest === undefined ? [] : [t('armoury.needs.rest', { value: wholeText(rest) })])
    ].join(', ')
  }

  /** What the items need of it, next to what the character has. */
  function needText({ need, state, missing }: RequirementRow): { text: string, class?: string } {
    if (need === undefined) return { text: t('armoury.needs.noNeed') }
    const value = wholeText(need)
    if (missing) return { text: t('armoury.needs.missing', { value, missing: wholeText(missing) }), class: 'text-error' }
    return state === 'unclear' ? { text: t('armoury.needs.unclear', { value }), class: 'text-warning' } : { text: t('armoury.needs.needed', { value }) }
  }

  /** A line that makes level and attributes uncertain. */
  const attributeNoteText = ({ kind, attributes, part }: AttributeNote) => t(`armoury.needs.notes.${kind}`, {
    name: sourceName(part.source), text: part.text ?? '', names: attributes.map(attribute => labelParts(attribute).name).join(', ')
  })

  /** `have` = what there is now, `left` = after a swap, `missing` = only the difference. */
  const shortageText = (shortages: NeedShortage[], form: 'have' | 'left' | 'missing' = 'have') => shortages.map(({ requirement, value, have }) => t(
    `armoury.unusable.${form}.${requirement === 'level' ? 'level' : 'attribute'}`,
    { what: requirement === 'level' ? '' : labelParts(requirement).name, value: wholeText(value), have: wholeText(have), missing: wholeText(value - have) }
  )).join('; ')
  /** Other items that are out and would be enough for it. */
  const causeText = ({ causes }: Pick<SetUnusableItem, 'causes'>) => causes.length ? t('armoury.unusable.because', { names: causes.map(sourceName).join(', ') }) : ''
  const withSet = ({ onlyWith }: Pick<SetUnusableItem, 'onlyWith'>) => onlyWith ? ` ${t('armoury.unusable.withSet', { set: WEAPON_SET_NAMES[onlyWith] })}` : ''
  function unusableTitle({ onlyWith, source }: SetUnusableItem): string {
    if (onlyWith) return t('armoury.unusable.titleWithSet', { set: WEAPON_SET_NAMES[onlyWith] })
    return t(source.isWish ? 'armoury.unusable.titleWish' : 'armoury.unusable.title')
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

  return { labelName, labelParts, needName, wholeText, givenText, needText, attributeNoteText, shortageText, causeText, withSet, unusableTitle, statName, valueText, statValue, statCell, deltaText, entryName, sourceName, gapText }
}
