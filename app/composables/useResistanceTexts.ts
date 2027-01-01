import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { countBonuses, knownRest, penaltyOf, stageOf, type GearCharacter } from '~/utils/gearCharacter'
import { WEAPON_SET_NAMES } from '~/utils/gearSlots'
import type { ResistanceDrop } from '~/utils/gearCompare'
import type { ResistanceStageId, Resistance } from '~/utils/resistanceRules'
import { RESISTANCES } from '~/utils/resistanceRules'
import type { ResistanceNote } from '~/utils/resistances'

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

  /** The settings of a character in one line. */
  function characterText(character?: GearCharacter): string {
    const known = knownRest(character).length
    return [
      stageText(stageOf(character)),
      t('armoury.character.bonusCount', { count: countBonuses(character) }, countBonuses(character)),
      t(`armoury.character.restState.${!known ? 'none' : known < RESISTANCES.length ? 'some' : 'all'}`)
    ].join(' · ')
  }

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

  return { resistanceName, percentText, givesText, stageText, characterText, dropText, noteText }
}
