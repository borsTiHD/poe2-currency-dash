import type { ExchangeType } from '~~/shared/types/poe'
import type { useDashboardSettings } from '~/composables/useDashboardSettings'
import { useItemPicker } from '~/composables/useItemPicker'
import type { ResolvedLine } from '~/utils/rates'
import {
  DEFAULT_DASHBOARD_ITEMS,
  MAX_DASHBOARD_CATEGORIES,
  MAX_DASHBOARD_ITEMS,
  availableSelection,
  defaultCardIds,
  defaultSelectionIds,
  selectDashboardItems,
  type DashboardItem
} from '~/utils/dashboardItems'

/** Items in the chart and in the market cards, per category or as a free selection over all categories. */
export function useDashboardSelection(settings: ReturnType<typeof useDashboardSettings>, options: {
  baseType: Ref<ExchangeType>
  /** Entries of the free selection in available categories. */
  visibleItems: Ref<DashboardItem[]>
  visibleCards: Ref<DashboardItem[]>
  lines: Ref<ResolvedLine[]>
}) {
  const { t } = useI18n()
  const toast = useToast()
  const {
    league,
    type,
    allCategories,
    allSelection,
    allCards,
    selectedIds: categorySelectedIds,
    statCurrencyIds: categoryCardIds,
    selectedIdsByType,
    statCurrencyIdsByType,
    settingsLoaded
  } = settings
  const { baseType, visibleItems, visibleCards, lines } = options

  /** Fills a category on the first visit and drops items that are gone. */
  function keepAvailable(idsByType: Ref<Partial<Record<ExchangeType, string[]>>>, defaults: (type: ExchangeType, ids: string[]) => string[]) {
    watchEffect(() => {
      if (!settingsLoaded.value || allCategories.value || !lines.value.length) return
      const currentType = type.value
      const available = lines.value.map(line => line.id)
      const next = availableSelection(idsByType.value[currentType], available, () => defaults(currentType, available))
      if (next) idsByType.value = { ...idsByType.value, [currentType]: next }
    })
  }
  keepAvailable(selectedIdsByType, defaultSelectionIds)
  keepAvailable(statCurrencyIdsByType, defaultCardIds)

  // All categories: the picker offers the filterable search, the cards always search everything.
  const picker = useItemPicker(league)
  const cardPicker = useItemPicker(league)
  const itemById = computed(() => {
    const map = new Map<string, DashboardItem>()
    const add = (item: DashboardItem) => {
      if (!map.has(item.id)) map.set(item.id, item)
    }
    for (const item of [...allSelection.value, ...allCards.value]) add(item)
    for (const line of lines.value) add({ type: line.type, id: line.id, name: line.name, image: line.image })
    for (const option of [...picker.options.value, ...cardPicker.options.value]) {
      add({ type: option.itemType, id: option.itemId, name: option.label, image: option.image })
    }
    return map
  })
  const typeOf = (id: string): ExchangeType => allCategories.value ? itemById.value.get(id)?.type ?? baseType.value : type.value

  function selectItems(list: Ref<DashboardItem[]>, ids: string[], others: DashboardItem[]) {
    const { items, limit } = selectDashboardItems(list.value, ids, id => itemById.value.get(id), others)
    list.value = items
    if (!limit) return
    toast.add({
      title: limit === 'limitItems'
        ? t('dashboard.limitItems', { max: MAX_DASHBOARD_ITEMS })
        : t('dashboard.limitCategories', { max: MAX_DASHBOARD_CATEGORIES }),
      color: 'warning',
      icon: 'i-lucide-triangle-alert'
    })
  }
  const selectedIds = computed<string[]>({
    get: () => allCategories.value ? visibleItems.value.map(item => item.id) : categorySelectedIds.value,
    set: (ids) => {
      if (allCategories.value) selectItems(allSelection, ids, allCards.value)
      else categorySelectedIds.value = ids
    }
  })
  const statCurrencyIds = computed<string[]>({
    get: () => allCategories.value ? visibleCards.value.map(item => item.id) : categoryCardIds.value,
    set: (ids) => {
      if (allCategories.value) selectItems(allCards, ids, allSelection.value)
      else categoryCardIds.value = ids
    }
  })

  const availableIdSet = computed(() => new Set(lines.value.map(l => l.id)))
  const selectedExistingIds = computed(() => selectedIds.value.filter(id => availableIdSet.value.has(id)))

  function selectDefaults() {
    if (allCategories.value) {
      allSelection.value = [...DEFAULT_DASHBOARD_ITEMS]
      return
    }
    if (!lines.value.length) return
    selectedIds.value = defaultSelectionIds(type.value, lines.value.map(line => line.id))
  }

  function clearSelection() {
    selectedIds.value = []
  }

  function toggleCurrency(id: string) {
    selectedIds.value = selectedIds.value.includes(id)
      ? selectedIds.value.filter(x => x !== id)
      : [...selectedIds.value, id]
  }

  return {
    selectedIds,
    statCurrencyIds,
    availableIdSet,
    selectedExistingIds,
    picker,
    cardPicker,
    typeOf,
    selectDefaults,
    clearSelection,
    toggleCurrency
  }
}
