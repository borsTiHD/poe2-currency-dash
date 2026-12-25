<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import type { CurrencySeries, ExchangeType } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import { seriesColor } from '~/utils/seriesColors'
import { formatChange, formatRateDisplay, seriesForRange } from '~/utils/rates'
import type { useItemPicker } from '~/composables/useItemPicker'
import { MAX_DASHBOARD_CATEGORIES, type DashboardItem } from '~/utils/dashboardItems'

interface SelectOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
  description?: string
}

const props = defineProps<{
  series: CurrencySeries[]
  targetName: string
  invertRate: boolean
  currencyOptions: SelectOption[]
  lineById: Map<string, ResolvedLine>
  availableIdSet: Set<string>
  exchangeLoading: boolean
  miniLink?: RouteLocationRaw
  /** Search over all categories; replaces `currencyOptions`. */
  itemPicker?: ReturnType<typeof useItemPicker>
  /** Selected items of all categories, also listed while their category is loading or without data. */
  items?: DashboardItem[]
  loadingTypes?: ReadonlySet<ExchangeType>
}>()

const { t } = useI18n()
const selectedIds = defineModel<string[]>('selectedIds', { required: true })
const colorMode = useColorMode()
const { highlightedId, highlight } = useHighlightedCurrency()

const emit = defineEmits<{
  selectDefaults: []
  clear: []
  toggle: [id: string]
}>()

const availableQuickPicks = computed(() =>
  QUICK_PICK_CURRENCY_IDS.filter(id => props.availableIdSet.has(id))
)

const itemById = computed(() => new Map((props.items ?? []).map(item => [item.id, item])))
const pickerType = computed({
  get: () => props.itemPicker?.type.value ?? 'all',
  set: (value) => {
    const type = props.itemPicker?.type
    if (type) type.value = value
  }
})
const unsearchable = computed(() => {
  const types = props.itemPicker?.unsearchableTypes.value ?? []
  const names = types.slice(0, 5).map(type => t(`categories.${type}`)).join(', ')
  if (!types.length) return null
  return types.length > 5 ? t('portfolio.namesMore', { names, more: types.length - 5 }) : names
})

function unavailableText(id: string): string {
  const item = itemById.value.get(id)
  return item && props.loadingTypes?.has(item.type) ? t('dashboard.itemLoading') : t('dashboard.itemUnavailable')
}

const selectedRows = computed(() => selectedIds.value
  .filter(id => props.availableIdSet.has(id) || itemById.value.has(id))
  .map((id) => {
    const index = props.series.findIndex(s => s.id === id)
    const series = index >= 0 ? props.series[index] : undefined
    const line = props.lineById.get(id)
    const change = series ? seriesForRange(series).change : undefined
    return {
      id,
      name: line?.name ?? itemById.value.get(id)?.name ?? id,
      image: line?.image ?? itemById.value.get(id)?.image,
      category: props.itemPicker ? t(`categories.${line?.type ?? itemById.value.get(id)?.type ?? 'Currency'}`) : null,
      available: Boolean(line),
      color: index >= 0 ? seriesColor(index, colorMode.value === 'dark') : undefined,
      reading: series ? formatRateDisplay(series.primaryValue) : null,
      conversion: series?.conversion,
      unit: props.invertRate ? line?.name ?? id : props.targetName,
      change,
      changeClass: change === undefined || !Number.isFinite(change) || change === 0
        ? 'text-muted'
        : change > 0 ? 'text-success' : 'text-error'
    }
  }))

function isSelected(id: string): boolean {
  return selectedIds.value.includes(id)
}
</script>

<template>
  <section class="flex min-w-0 flex-col border border-default bg-elevated">
    <header class="flex items-center justify-between gap-3 border-b border-default px-4 py-3">
      <h2 class="min-w-0 truncate font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
        {{ itemPicker ? t('dashboard.itemsTitle') : t('picker.title') }}
      </h2>
      <div class="flex shrink-0 items-center gap-1">
        <UTooltip
          v-if="miniLink && selectedIds.length"
          :text="t('mini.openHint')"
        >
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-picture-in-picture-2"
            :to="miniLink"
            target="_blank"
            :aria-label="t('mini.open')"
          />
        </UTooltip>
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          @click="emit('selectDefaults')"
        >
          {{ t('picker.defaults') }}
        </UButton>
        <UButton
          size="xs"
          color="neutral"
          variant="ghost"
          @click="emit('clear')"
        >
          {{ t('picker.clear') }}
        </UButton>
      </div>
    </header>

    <div class="space-y-4 p-4">
      <p class="layout-hint text-xs text-muted">
        {{ itemPicker ? t('dashboard.itemsSubtitle') : t('picker.subtitle') }}
      </p>
      <div
        v-if="itemPicker"
        class="space-y-2"
      >
        <DashboardItemSelect
          v-model="selectedIds"
          :picker="itemPicker"
          :items="items ?? []"
          :placeholder="t('dashboard.addItem')"
          :label="t('dashboard.addItem')"
          class="w-full"
        />
        <USelectMenu
          v-model="pickerType"
          :items="itemPicker.categoryOptions.value"
          value-key="value"
          label-key="label"
          size="sm"
          icon="i-lucide-list-filter"
          :aria-label="t('portfolio.categoryFilter')"
          class="w-full"
        />
        <p
          v-if="unsearchable"
          class="text-xs text-muted"
        >
          {{ t('portfolio.unsearchable', { categories: unsearchable }) }}
        </p>
      </div>
      <USelectMenu
        v-else
        v-model="selectedIds"
        :items="currencyOptions"
        value-key="value"
        label-key="label"
        multiple
        searchable
        icon="i-lucide-plus"
        :loading="exchangeLoading"
        :placeholder="t('picker.searchPlaceholder')"
        :aria-label="t('picker.selectedCurrencies')"
        class="w-full"
      />

      <ul
        v-if="selectedRows.length"
        class="divide-y divide-default border-y border-default"
      >
        <li
          v-for="row in selectedRows"
          :key="row.id"
          class="group flex items-center gap-2.5 py-1.5 pr-0.5 transition-opacity"
          :class="highlightedId && highlightedId !== row.id ? 'opacity-55' : ''"
          @mouseenter="highlight(row.id)"
          @mouseleave="highlight(null)"
        >
          <span
            class="h-0.5 w-3 shrink-0"
            :style="{ backgroundColor: row.color ?? 'var(--ui-border-accented)' }"
            aria-hidden="true"
          />
          <img
            v-if="row.image"
            :src="row.image"
            alt=""
            class="size-5 shrink-0 object-contain"
            loading="lazy"
          >
          <UIcon
            v-else
            name="i-lucide-coins"
            class="size-4 shrink-0 text-dimmed"
          />
          <span class="min-w-0 flex-1">
            <span
              class="block truncate text-sm text-toned group-hover:text-highlighted"
              :title="row.name"
            >{{ row.name }}</span>
            <span
              v-if="row.category"
              class="block truncate text-[11px] text-dimmed"
            >{{ row.category }}</span>
          </span>
          <span
            v-if="!row.available"
            class="shrink-0 text-xs text-dimmed"
          >{{ unavailableText(row.id) }}</span>
          <span
            v-if="row.reading"
            class="shrink-0 text-right text-xs"
            :title="`${row.reading} ${row.unit}`"
          >
            <ConvertedMark
              :conversion="row.conversion"
              :item-name="row.name"
              :target-name="targetName"
              plain
            />
            <span class="font-semibold text-highlighted">{{ row.reading }}</span>
            <span
              v-if="row.change !== undefined"
              class="ml-1.5 inline-block w-14"
              :class="row.changeClass"
            >{{ formatChange(row.change) }}</span>
          </span>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            icon="i-lucide-x"
            :aria-label="t('picker.remove', { name: row.name })"
            class="opacity-50 group-hover:opacity-100 focus-visible:opacity-100"
            @click="emit('toggle', row.id)"
          />
        </li>
      </ul>

      <div
        v-if="availableQuickPicks.length"
        class="space-y-2"
      >
        <p class="font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase">
          {{ t('picker.quickPicks') }}
        </p>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="id in availableQuickPicks"
            :key="id"
            type="button"
            :aria-pressed="isSelected(id)"
            class="inline-flex h-7 items-center gap-1.5 border px-2 text-xs transition-colors"
            :class="isSelected(id)
              ? 'border-primary bg-primary/10 text-highlighted'
              : 'border-default text-muted hover:border-accented hover:text-highlighted'"
            @click="emit('toggle', id)"
          >
            <img
              v-if="lineById.get(id)?.image"
              :src="lineById.get(id)?.image"
              alt=""
              class="size-4 object-contain"
              loading="lazy"
            >
            <span>{{ lineById.get(id)?.name ?? id }}</span>
          </button>
        </div>
      </div>
    </div>

    <div class="layout-hint mt-auto space-y-1.5 border-t border-default px-4 py-3 text-[11px] leading-5 text-dimmed">
      <p v-if="itemPicker">
        {{ t('dashboard.categoryLimitNote', { max: MAX_DASHBOARD_CATEGORIES }) }}
      </p>
      <template v-else>
        <p>{{ t('picker.noteCurrency') }}</p>
        <p>{{ t('picker.noteOtherCategories') }}</p>
      </template>
    </div>
  </section>
</template>
