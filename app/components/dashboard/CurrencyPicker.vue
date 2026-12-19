<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import type { CurrencySeries } from '~~/shared/types/poe'
import type { ResolvedLine } from '~/utils/rates'
import { seriesColor } from '~/utils/seriesColors'
import { formatChange, formatRateDisplay, seriesForRange } from '~/utils/rates'
import type { RangeMode } from '~/composables/useDashboardSettings'

interface SelectOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
  description?: string
}

const props = defineProps<{
  series: CurrencySeries[]
  range: RangeMode
  targetName: string
  invertRate: boolean
  currencyOptions: SelectOption[]
  lineById: Map<string, ResolvedLine>
  availableIdSet: Set<string>
  exchangeLoading: boolean
  miniLink?: RouteLocationRaw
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

const selectedRows = computed(() => selectedIds.value
  .filter(id => props.availableIdSet.has(id))
  .map((id) => {
    const index = props.series.findIndex(s => s.id === id)
    const series = index >= 0 ? props.series[index] : undefined
    const line = props.lineById.get(id)
    const change = series ? seriesForRange(series, props.range).change : undefined
    return {
      id,
      name: line?.name ?? id,
      image: line?.image,
      color: index >= 0 ? seriesColor(index, colorMode.value === 'dark') : undefined,
      reading: series ? formatRateDisplay(series.primaryValue) : null,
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
        {{ t('picker.title') }}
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
        {{ t('picker.subtitle') }}
      </p>
      <USelectMenu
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
          <span class="min-w-0 flex-1 truncate text-sm text-toned group-hover:text-highlighted">{{ row.name }}</span>
          <span
            v-if="row.reading"
            class="shrink-0 text-right text-xs"
            :title="`${row.reading} ${row.unit}`"
          >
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
      <p>{{ t('picker.noteCurrency') }}</p>
      <p>{{ t('picker.noteOtherCategories') }}</p>
    </div>
  </section>
</template>
