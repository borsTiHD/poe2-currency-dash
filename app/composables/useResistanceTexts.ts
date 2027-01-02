import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { countBonuses, knownAttributes, knownRest, penaltyOf, stageOf, type GearCharacter } from '~/utils/gearCharacter'
import { WEAPON_SET_NAMES } from '~/utils/gearSlots'
import type { ResistanceDrop } from '~/utils/gearCompare'
import { limitOfDifference } from '~/utils/gearStats'
import { ITEM_ATTRIBUTES } from '~/utils/itemText'
import type { ResistanceStageId, Resistance } from '~/utils/resistanceRules'
import { RESISTANCES } from '~/utils/resistanceRules'
import type { ResistanceNote, ResistanceRow } from '~/utils/resistances'

/** Names and numbers of the resistances and of what decides about them. */
export function useResistanceTexts() {
  const { t, locale } = useI18n()
  const { sourceName } = useGearStatTexts()

  const resistanceName = (resistance: Resistance) => t(`armoury.resistances.names.${resistance}`)
  const percentText = (value: number, signed = false) => (value / 100).toLocaleString(locale.value, { style: 'percent', ...(signed ? { signDisplay: 'exceptZero' as const } : {}) })

  /** `+5 % Feuer, +5 % Kälte` */
  const givesText = (gives: Partial<Record<Resistance, number>>) => RESISTANCES
    .flatMap(resistance => gives[resistance] ? [`${percentText(gives[resistance], true)} ${resistanceName(resistance)}`] : [])
    .join(', ')

  const stageText = (stage: ResistanceStageId) => t('armoury.character.stage', { name: t(`armoury.character.stages.${stage}`), penalty: percentText(0 - penaltyOf(stage)) })

  const atLeast = (text: string, limit?: 'min') => limit ? `≥ ${text}` : text
  /** What counts, and the value without the maximum in brackets like in the game when it is higher. */
  const totalText = ({ shown, total, limit }: ResistanceRow) => [atLeast(percentText(shown), limit), ...(total > shown ? [`(${total.toLocaleString(locale.value)})`] : [])]

  /** From the maximum, short enough to stand below the number; `≤` and `≥` come from wishes. */
  function distanceOf(row: ResistanceRow): { text: string, class: string } {
    if (row.isFixed) return { text: t('armoury.resistances.seeNote'), class: 'text-warning' }
    const distance = row.missing || row.total - row.maximum
    const limit = row.missing ? row.missingLimit : limitOfDifference(row.maximumLimit, row.limit)
    if (limit === 'open') return { text: t('armoury.resistances.openDistance'), class: 'text-muted' }
    const value = `${limit ? `${limit === 'min' ? '≥' : '≤'} ` : ''}${distance.toLocaleString(locale.value)}`
    if (row.missing) return { text: t('armoury.resistances.missing', { value }), class: 'text-error' }
    return { text: distance ? t('armoury.resistances.over', { value }) : t('armoury.resistances.reached'), class: 'text-success' }
  }

  const bonusText = (character?: GearCharacter) => t('armoury.character.bonusCount', { count: countBonuses(character) }, countBonuses(character))
  function restText(character?: GearCharacter): string {
    const known = knownRest(character).length + knownAttributes(character).length
    return t(`armoury.character.restState.${!known ? 'none' : known < RESISTANCES.length + ITEM_ATTRIBUTES.length ? 'some' : 'all'}`)
  }

  /** The settings of a character in one line. */
  const characterText = (character?: GearCharacter) => [...(character?.level ? [t('armoury.character.level', { level: character.level })] : []), stageText(stageOf(character)), bonusText(character), restText(character)].join(' · ')

  function dropText({ resistance, from, to, missing, isPartial, set }: ResistanceDrop): string {
    const what = t('armoury.resistances.drop', { name: resistanceName(resistance), from: from.toLocaleString(locale.value), to: percentText(to), missing: missing.toLocaleString(locale.value) })
    return [
      set ? t('armoury.resistances.inSet', { set: WEAPON_SET_NAMES[set], text: what }) : what,
      ...(isPartial ? [t('armoury.resistances.dropPartial')] : [])
    ].join(' ')
  }

  /** A line that is not part of the numbers, and why. */
  function noteText({ kind, resistances, part }: ResistanceNote): string {
    const names = resistances.length === RESISTANCES.length ? t('armoury.resistances.names.all') : resistances.map(resistanceName).join(', ')
    return t(`armoury.resistances.notes.${kind}`, { name: sourceName(part.source), text: part.text ?? names, names })
  }

  return { resistanceName, percentText, givesText, stageText, atLeast, totalText, distanceOf, bonusText, restText, characterText, dropText, noteText }
}
