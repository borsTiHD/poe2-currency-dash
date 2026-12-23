import type { ExchangeType, ItemListEntry } from '~~/shared/types/poe'
import { EXCHANGE_TYPES, TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { useExchange, useItemList } from '~/composables/usePoeApi'
import { useAppFeatures } from '~/composables/useAppFeatures'
import { useDemoMode } from '~/composables/useDemoMode'
import demoFixtureIndex from '~/demo/fixture/index.json'
import { resolveLines } from '~/utils/rates'
import { compareText } from '~/utils/sort'
import { itemRarity, portfolioKey } from '~/utils/portfolio'

export type ItemPickerType = ExchangeType | 'all'

export interface ItemPickerOption {
  label: string
  /** `type:id` */
  value: string
  itemType: ExchangeType
  itemId: string
  description?: string
  image?: string
  avatar?: { src: string, alt: string, loading: 'lazy' }
}

/**
 * Item search over all categories: reads the stored item list of the recorded categories, loaded on first use
 * (`used`). A single category (`type`) uses the live exchange data instead (same cache key as everywhere else),
 * which also covers unrecorded categories.
 */
export function useItemPicker(league: Ref<string>) {
  const { t } = useI18n()
  const { tradeEnabled } = useAppFeatures()
  const { demoBuild } = useDemoMode()
  const demoTypes = demoBuild ? new Set<string>(demoFixtureIndex.types) : null

  const allowedTypes = computed(() => EXCHANGE_TYPES.filter(type =>
    type === TRACKED_ITEMS_TYPE ? tradeEnabled.value : !demoTypes || demoTypes.has(type)))
  const type = ref<ItemPickerType>('all')
  const used = ref(false)
  const all = computed(() => type.value === 'all')
  const listQuery = useItemList(league, computed(() => all.value && used.value))
  const category = computed<ExchangeType>(() => type.value === 'all' ? 'Currency' : type.value)
  const exchangeQuery = useExchange(league, category, computed(() => !all.value))

  const items = computed<ItemListEntry[]>(() => {
    if (all.value) {
      const allowed = new Set(allowedTypes.value)
      return (listQuery.currentData.value?.items ?? []).filter(item => allowed.has(item.type))
    }
    const data = exchangeQuery.data.value
    if (!data || data.league !== league.value || data.type !== type.value) return []
    return resolveLines(data).map(line => ({ type: line.type, id: line.id, name: line.name, image: line.image, baseType: line.baseType }))
  })
  const options = computed<ItemPickerOption[]>(() => items.value
    .map(item => ({
      label: item.name,
      value: portfolioKey(item),
      itemType: item.type,
      itemId: item.id,
      description: [
        all.value ? t(`categories.${item.type}`) : null,
        item.baseType !== item.name ? item.baseType : null,
        rarityLabel(item)
      ].filter(Boolean).join(' · ') || undefined,
      image: item.image,
      avatar: item.image ? { src: item.image, alt: item.name, loading: 'lazy' as const } : undefined
    }))
    .sort((a, b) => compareText(a.label, b.label) || compareText(a.description ?? '', b.description ?? '')))
  /** Categories the search over all categories cannot find, because this server does not record them. */
  const unsearchableTypes = computed<ExchangeType[]>(() => {
    const list = listQuery.currentData.value?.items
    if (!all.value || !list) return []
    const known = new Set(list.map(item => item.type))
    return allowedTypes.value.filter(value => value !== TRACKED_ITEMS_TYPE && !known.has(value))
  })
  const categoryOptions = computed(() => [
    { label: t('portfolio.allCategories'), value: 'all' as ItemPickerType },
    ...allowedTypes.value.map(value => ({ label: t(`categories.${value}`), value: value as ItemPickerType }))
  ])

  function rarityLabel(item: { type: ExchangeType, id: string }): string | null {
    const rarity = itemRarity(item.type, item.id)
    return rarity ? t(`portfolio.rarity.${rarity}`) : null
  }

  return {
    allowedTypes,
    type,
    used,
    options,
    loading: computed(() => all.value ? listQuery.isLoading.value : exchangeQuery.isLoading.value),
    error: computed(() => all.value ? listQuery.isError.value : exchangeQuery.isError.value),
    unsearchableTypes,
    categoryOptions,
    rarityLabel
  }
}
