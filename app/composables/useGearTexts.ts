import { BENCH, WEAPON_SET_NAMES, weaponSlotOf, type GearPlace } from '~/utils/gearSlots'
import { activeGearSet, type ArmouryStore, type GearCost, type GearNotice, type GearSet } from '~/utils/gearStore'
import type { GearPasteProblem } from '~/utils/gearPaste'
import { costCurrency } from '~/utils/gearCosts'
import { editorTitle, type ItemEditorState } from '~/utils/itemEditor'

/** Translated names around the gear of a character. */
export function useGearTexts() {
  const { t, locale } = useI18n()

  /** Weapon slots name their set, because there are three of them. */
  function placeName(place: GearPlace | typeof BENCH): string {
    if (place === BENCH) return t('armoury.bench.title')
    if (place === 'jewels') return t('armoury.slots.jewel')
    const weapon = weaponSlotOf(place)
    return weapon ? t('armoury.slots.weapon', { hand: t(`armoury.slots.${weapon.hand}`), set: WEAPON_SET_NAMES[weapon.set] }) : t(`armoury.slots.${place}`)
  }

  /** Sets without a name are counted. */
  function setName(store: ArmouryStore, set: GearSet = activeGearSet(store)): string {
    return set.name || t('armoury.sets.numbered', { number: store.sets.findIndex(({ id }) => id === set.id) + 1 })
  }

  function costText({ amount, currency }: GearCost): string {
    return `${amount.toLocaleString(locale.value, { maximumFractionDigits: 3 })} × ${costCurrency(currency).name}`
  }

  /** A converted or added up cost: as many digits as say something. */
  function roundedCostText({ amount, currency }: GearCost, signed = false): string {
    const digits = Math.abs(amount) < 1 ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 }
    return `${amount.toLocaleString(locale.value, { ...digits, ...(signed ? { signDisplay: 'exceptZero' as const } : {}) })} × ${costCurrency(currency).name}`
  }

  function noticeText(notice: GearNotice): string {
    if (notice.kind === 'quiverWithoutBow') return t('armoury.notices.quiverWithoutBow', { set: WEAPON_SET_NAMES[notice.set] })
    return t('armoury.notices.jewelLimit', { name: notice.name, count: notice.count, limit: notice.limit })
  }

  function problemText(problem: GearPasteProblem, itemClass = ''): string {
    if (problem === 'emptySearch' || problem === 'notGear' || problem === 'jewelsFull') return t(`armoury.problems.${problem}`, { itemClass })
    return t(`itemEditor.problems.${problem}`)
  }

  /** Like the title of its card: name, base type or item class. */
  function wishName(wish: ItemEditorState): string {
    return editorTitle(wish) || t('armoury.wish.anyItem')
  }

  return { placeName, setName, costText, roundedCostText, noticeText, problemText, wishName }
}
