import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'

/** Select options, name and picture of the target on pages that only offer typical currencies. */
export function useTypicalTargetOptions(targetId: Ref<TypicalCurrencyId>) {
  return {
    targetName: computed(() => TYPICAL_CURRENCY_META[targetId.value].name),
    targetImage: computed(() => TYPICAL_CURRENCY_META[targetId.value].image),
    targetOptions: computed(() => TYPICAL_CURRENCY_IDS.map((id) => {
      const { name, image } = TYPICAL_CURRENCY_META[id]
      return { label: name, value: id as TypicalCurrencyId, avatar: { src: image, alt: name } }
    }))
  }
}
