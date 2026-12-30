<script setup lang="ts">
import { formatChange } from '~/utils/rates'
import type { PriceConversion } from '~~/shared/utils/priceOrigin'
import type { LayoutPage } from '~/utils/layoutSections'
import type { useItemPicker } from '~/composables/useItemPicker'
import type { DashboardItem } from '~/utils/dashboardItems'

interface StatItem {
  id: string
  label: string
  value: string
  hint?: string
  inverseHint?: string
  image?: string
  sparkline?: Array<number | null>
  change?: number
  conversion?: PriceConversion | null
}

interface CurrencyOption {
  label: string
  value: string
  avatar?: { src: string, alt: string }
}

const { t } = useI18n()
const props = defineProps<{
  items: StatItem[]
  currencyOptions: CurrencyOption[]
  targetName: string
  targetAmount?: number
  invertRate?: boolean
  linkFor: (id: string) => { path: string, query: Record<string, string> }
  layoutPage?: LayoutPage
  /** Search over all categories; replaces `currencyOptions`. */
  itemPicker?: ReturnType<typeof useItemPicker>
  selectedItems?: DashboardItem[]
}>()

const statCurrencyIds = defineModel<string[]>('statCurrencyIds', { required: true })
const { highlightedId, highlight } = useHighlightedCurrency()

const availableIds = computed(() => new Set(props.currencyOptions.map(o => o.value)))

const visibleSelection = computed({
  get: () => statCurrencyIds.value.filter(id => availableIds.value.has(id)),
  set: (ids: string[]) => {
    statCurrencyIds.value = ids
  }
})

function hideCard(id: string) {
  statCurrencyIds.value = statCurrencyIds.value.filter(x => x !== id)
}

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}

function changeIcon(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'i-lucide-minus'
  return value > 0 ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-right'
}

const cards = computed(() => props.items.map((stat) => {
  const [amount = stat.value, ...rest] = stat.value.split(' ')
  return { ...stat, amount, unit: rest.join(' ') }
}))
</script>

<template>
  <section class="space-y-3">
    <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div class="space-y-0.5">
        <div class="flex items-center gap-1.5">
          <h2 class="font-condensed text-base font-semibold tracking-[0.08em] text-highlighted uppercase">
            {{ t('stats.title') }}
          </h2>
          <LayoutHideButton
            v-if="layoutPage"
            :page="layoutPage"
            section="stats"
          />
        </div>
        <p class="layout-hint text-xs text-muted">
          {{ t('stats.subtitle') }}
        </p>
      </div>
      <DashboardItemSelect
        v-if="itemPicker"
        v-model="statCurrencyIds"
        :picker="itemPicker"
        :items="selectedItems ?? []"
        :placeholder="t('dashboard.addCards')"
        :label="t('dashboard.addCards')"
        class="w-full sm:w-72"
      />
      <USelectMenu
        v-else
        v-model="visibleSelection"
        :items="currencyOptions"
        value-key="value"
        label-key="label"
        multiple
        searchable
        icon="i-lucide-plus"
        :placeholder="t('stats.addCurrencies')"
        class="w-full sm:w-72"
      />
    </div>

    <div
      v-if="cards.length"
      class="grid auto-rows-fr grid-cols-[repeat(auto-fit,minmax(13.5rem,1fr))] gap-3"
    >
      <article
        v-for="card in cards"
        :key="card.id"
        class="group relative isolate flex min-h-36 flex-col overflow-hidden border border-t-2 border-default border-t-primary bg-elevated transition-[border-color,translate,box-shadow] duration-300 ease-out hover:-translate-y-0.5 hover:border-accented hover:shadow-[0_10px_24px_-12px_rgb(0_0_0/0.45)]"
        :class="highlightedId && highlightedId !== card.id ? 'opacity-70' : ''"
        @mouseenter="highlight(card.id)"
        @mouseleave="highlight(null)"
      >
        <NuxtLink
          :to="linkFor(card.id)"
          :aria-label="card.label"
          class="absolute inset-0 z-10"
          @focus="highlight(card.id)"
          @blur="highlight(null)"
        />
        <ItemIcon
          v-if="card.image"
          :fallback="false"
          :src="card.image"
          aria-hidden="true"
          class="pointer-events-none absolute -right-4 -bottom-6 -z-10 size-36 object-contain opacity-[0.13] transition-[opacity,scale,rotate] duration-500 ease-out select-none group-hover:scale-110 group-hover:-rotate-6 group-hover:opacity-25 dark:opacity-[0.16]"
          loading="lazy"
        />
        <div
          v-if="card.sparkline?.length"
          class="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-3/5"
          aria-hidden="true"
        >
          <DashboardSparkline
            :values="card.sparkline"
            :positive="(card.change ?? 0) >= 0"
            :width="240"
            :height="90"
            stretch
            class="h-full w-full opacity-30 transition-opacity duration-500 group-hover:opacity-60"
          />
        </div>

        <div class="pointer-events-none relative z-20 flex flex-1 flex-col gap-3 p-4">
          <div class="flex items-center gap-2">
            <h3
              class="min-w-0 flex-1 truncate font-condensed text-[13px] font-semibold tracking-[0.06em] text-toned uppercase"
              :title="card.label"
            >
              {{ card.label }}
            </h3>
            <span class="max-w-1/2 shrink-0 truncate font-mono text-[11px] text-primary transition-opacity group-hover:opacity-0">
              {{ t('stats.catalogueNo', { id: card.id }) }}
            </span>
            <UButton
              size="xs"
              color="neutral"
              variant="ghost"
              icon="i-lucide-x"
              :aria-label="t('stats.hideCard', { label: card.label })"
              class="pointer-events-auto absolute top-2.5 right-2.5 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
              @click.stop="hideCard(card.id)"
              @keydown.enter.stop
              @keydown.space.stop
            />
          </div>

          <p
            class="flex min-w-0 items-baseline gap-1.5"
            :title="card.value"
          >
            <ConvertedMark
              :conversion="card.conversion"
              :item-name="card.label"
              :target-name="targetName"
              :invert="invertRate"
              :amount="targetAmount"
              class="pointer-events-auto text-lg leading-none"
            />
            <span class="shrink-0 text-[1.75rem] leading-none font-semibold tracking-tight whitespace-nowrap text-highlighted">
              {{ card.amount }}
            </span>
            <span
              v-if="card.unit"
              class="min-w-0 truncate text-sm text-muted"
            >
              {{ card.unit }}
            </span>
          </p>

          <p
            v-if="card.inverseHint"
            class="-mt-1.5 truncate text-xs text-muted"
          >
            {{ card.inverseHint }}
          </p>

          <div class="mt-auto flex min-w-0 items-center gap-2 text-xs">
            <span
              v-if="card.change !== undefined"
              class="inline-flex items-center gap-0.5 font-semibold"
              :class="changeClass(card.change)"
            >
              <UIcon
                :name="changeIcon(card.change)"
                class="size-3.5"
              />
              {{ formatChange(card.change) }}
            </span>
            <span
              v-if="card.hint"
              class="truncate text-dimmed"
            >
              {{ card.hint }}
            </span>
          </div>
        </div>
      </article>
    </div>

    <div
      v-else
      class="border border-dashed border-accented px-4 py-8 text-center text-sm text-muted"
    >
      {{ t('stats.empty') }}
    </div>
  </section>
</template>
