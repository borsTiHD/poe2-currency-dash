import type { ExchangeType } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { compareByLabel } from '~/utils/sort'

/** Categories this server offers (tracked items only with trade, the demo build only the fixture) and their select options. */
export function useCategoryOptions() {
  const { t } = useI18n()
  const { tradeEnabled } = useAppFeatures()
  const demoTypes = useDemoBuild() ? new Set<string>(demoFixtureIndex.types) : null

  function isAvailableType(type: ExchangeType): boolean {
    return type === TRACKED_ITEMS_TYPE ? tradeEnabled.value : !demoTypes || demoTypes.has(type)
  }

  const isPrimary = (type: ExchangeType) => type === 'Currency' || type === TRACKED_ITEMS_TYPE
  const toOption = (type: ExchangeType) => ({ label: t(`categories.${type}`), value: type })
  const availableTypes = computed(() => EXCHANGE_TYPES.filter(isAvailableType))

  return {
    isAvailableType,
    availableTypes,
    primaryOptions: computed(() => (['Currency', TRACKED_ITEMS_TYPE] as ExchangeType[]).filter(isAvailableType).map(toOption)),
    otherOptions: computed(() => availableTypes.value.filter(type => !isPrimary(type)).map(toOption).sort(compareByLabel))
  }
}
