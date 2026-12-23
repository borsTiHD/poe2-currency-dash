<script setup lang="ts">
import type { ExchangeType, GggStabilityResponse } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { formatChange, formatChartNumber, formatCompact } from '~/utils/rates'
import { formatLoss, stabilityPriceUnit, stabilityTrend } from '~/utils/stability'
import type { LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  stability: GggStabilityResponse
  /** Comparison target of the dashboard, the prices follow it when it is a main currency. */
  targetId: string
  linkFor: (id: string, type: ExchangeType) => { path: string, query: Record<string, string> }
  layoutPage?: LayoutPage
}>()

const { t } = useI18n()
const { formatDateTime } = useLocalDateTime()

const visible = computed(() => props.stability.status !== 'disabled' && props.stability.status !== 'notRecorded')

const priceUnit = computed(() => {
  const { id, inDivine } = stabilityPriceUnit(props.targetId, props.stability.references)
  return { ...TYPICAL_CURRENCY_META[id], inDivine }
})

const rows = computed(() => props.stability.rows.map(row => ({
  ...row,
  key: row.id ? `${row.type}:${row.id}` : row.name,
  link: row.id && row.type ? props.linkFor(row.id, row.type) : undefined,
  stock: row.stock === null ? null : Math.round(row.stock),
  trend: stabilityTrend(row.change),
  priceLabel: formatChartNumber(row.price / priceUnit.value.inDivine)
})))

const references = computed(() => props.stability.references.map(entry => ({
  ...entry,
  ...TYPICAL_CURRENCY_META[entry.id],
  against: TYPICAL_CURRENCY_META[entry.against],
  priceLabel: formatChartNumber(entry.price)
})))

const asOf = computed(() => {
  const hour = props.stability.latestHour
  return hour === null ? null : formatDateTime(hour + 3_600_000)
})

function changeClass(change: number): string {
  if (change === 0) return 'text-muted'
  return change > 0 ? 'text-success' : 'text-error'
}
</script>

<template>
  <section
    v-if="visible"
    class="border border-default bg-elevated"
  >
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <UIcon
          name="i-lucide-shield-check"
          class="size-5 shrink-0 text-primary"
        />
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] whitespace-nowrap text-highlighted uppercase">
          {{ t('stability.title') }}
        </h2>
        <span class="font-condensed text-xs font-semibold tracking-[0.12em] whitespace-nowrap text-primary uppercase">
          {{ t('stability.window') }}
        </span>
        <UPopover
          mode="hover"
          :open-delay="150"
          :content="{ side: 'bottom', align: 'start' }"
        >
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-info"
            :aria-label="t('stability.details')"
          />
          <template #content>
            <div class="max-w-sm space-y-2 p-3 text-xs leading-5">
              <p class="text-sm text-toned">
                {{ t('stability.description', { hours: stability.coveredHours }) }}
              </p>
              <p class="text-muted">
                {{ t('stability.measure') }}
              </p>
              <p class="text-muted">
                {{ t('stability.priceHint', { target: priceUnit.name }) }}
              </p>
              <p class="text-muted">
                {{ t('stability.filter', { count: stability.ranked }) }}
              </p>
              <p class="text-muted">
                {{ t('stability.costs') }}
              </p>
              <p
                v-if="asOf"
                class="text-muted"
              >
                {{ t('stability.asOf', { time: asOf }) }}
              </p>
              <p class="text-dimmed">
                {{ t('recommendation.disclaimer') }}
              </p>
            </div>
          </template>
        </UPopover>
      </div>
      <span class="min-w-0 truncate text-xs text-muted">{{ t('stability.unit') }}</span>
      <LayoutHideButton
        v-if="layoutPage"
        :page="layoutPage"
        section="stability"
        class="ml-auto"
      />
    </div>

    <p
      v-if="!rows.length"
      class="px-4 py-6 text-sm text-muted"
    >
      {{ stability.status === 'ok' ? t('stability.none') : t('stability.tooShort', { covered: stability.coveredHours, needed: stability.minHours }) }}
    </p>

    <table
      v-else
      class="w-full table-fixed text-sm"
    >
      <caption class="sr-only">
        {{ t('stability.description', { hours: stability.coveredHours }) }}
      </caption>
      <thead class="text-xs text-muted">
        <tr class="border-b border-default">
          <th class="py-2 pr-2 pl-4 text-left font-medium">
            {{ t('stability.item') }}
          </th>
          <th
            class="hidden w-26 px-2 py-2 text-right font-medium lg:table-cell"
            :title="t('stability.priceHint', { target: priceUnit.name })"
          >
            {{ t('stability.price') }}
          </th>
          <th class="hidden w-28 px-2 py-2 text-left font-medium md:table-cell">
            {{ t('stability.course') }}
          </th>
          <th
            class="w-18 px-1 py-2 text-right font-medium sm:w-30 sm:px-2"
            :title="t('stability.drawdownHint')"
          >
            {{ t('stability.drawdown') }}
          </th>
          <th
            class="hidden w-30 px-2 py-2 text-right font-medium sm:table-cell"
            :title="t('stability.worstDayHint')"
          >
            {{ t('stability.worstDay') }}
          </th>
          <th class="w-25 py-2 pr-4 pl-1 text-right font-medium sm:w-28 sm:pl-2 lg:pr-2">
            {{ t('stability.change') }}
          </th>
          <th class="hidden w-28 px-2 py-2 text-right font-medium lg:table-cell">
            {{ t('stability.turnover') }}
          </th>
          <th
            class="hidden w-24 py-2 pr-4 pl-2 text-right font-medium lg:table-cell"
            :title="t('stability.supplyHint')"
          >
            {{ t('stability.supply') }}
          </th>
        </tr>
      </thead>
      <tbody class="divide-y divide-default">
        <tr
          v-for="row in rows"
          :key="row.key"
        >
          <td class="py-1.5 pr-2 pl-4">
            <div class="flex min-w-0 items-center gap-2.5">
              <img
                v-if="row.image"
                :src="row.image"
                alt=""
                class="size-6 shrink-0 object-contain"
                loading="lazy"
              >
              <UIcon
                v-else
                name="i-lucide-coins"
                class="size-5 shrink-0 text-dimmed"
              />
              <div class="min-w-0">
                <NuxtLink
                  v-if="row.link"
                  :to="row.link"
                  class="line-clamp-2 font-medium text-highlighted hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
                  :title="t('stability.open', { name: row.name })"
                >
                  {{ row.name }}
                </NuxtLink>
                <span
                  v-else
                  class="line-clamp-2 font-medium text-highlighted"
                >{{ row.name }}</span>
                <span class="block text-xs whitespace-nowrap text-toned tabular-nums lg:hidden">
                  {{ row.priceLabel }}
                  <DashboardCurrencyUnit
                    :name="priceUnit.name"
                    :image="priceUnit.image"
                  />
                </span>
                <span class="block text-xs text-dimmed lg:hidden">
                  {{ t('stability.turnoverShort', { value: formatCompact(row.turnover) }) }}<span
                    v-if="row.stock !== null"
                    class="hidden sm:inline"
                  > · {{ t('stability.supplyShort', { value: formatCompact(row.stock) }) }}</span>
                </span>
              </div>
            </div>
          </td>
          <td class="hidden px-2 py-1.5 text-right font-semibold whitespace-nowrap text-highlighted tabular-nums lg:table-cell">
            {{ row.priceLabel }}
            <DashboardCurrencyUnit
              :name="priceUnit.name"
              :image="priceUnit.image"
            />
          </td>
          <td class="hidden px-2 py-1.5 md:table-cell">
            <DashboardSparkline
              :values="row.prices"
              :positive="row.change >= 0"
              :width="96"
              :height="28"
            />
          </td>
          <td class="px-1 py-1.5 text-right font-semibold text-highlighted tabular-nums sm:px-2">
            {{ formatLoss(row.drawdown) }}
          </td>
          <td class="hidden px-2 py-1.5 text-right text-toned tabular-nums sm:table-cell">
            {{ formatLoss(row.worstDay) }}
          </td>
          <td class="py-1.5 pr-4 pl-2 text-right lg:pr-2">
            <span
              class="block tabular-nums"
              :class="changeClass(row.change)"
            >{{ formatChange(row.change) }}</span>
            <span class="block text-xs text-muted">{{ t(`stability.trend.${row.trend}`) }}</span>
          </td>
          <td class="hidden px-2 py-1.5 text-right text-toned tabular-nums lg:table-cell">
            {{ formatCompact(row.turnover) }}
            <DashboardCurrencyUnit
              :name="TYPICAL_CURRENCY_META.divine.name"
              :image="TYPICAL_CURRENCY_META.divine.image"
            />
          </td>
          <td class="hidden py-1.5 pr-4 pl-2 text-right text-toned tabular-nums lg:table-cell">
            {{ formatCompact(row.stock) }}
          </td>
        </tr>
      </tbody>
      <tbody
        v-if="references.length"
        class="border-t-2 border-default"
      >
        <tr>
          <th
            scope="rowgroup"
            class="pt-2.5 pb-1 pl-4 text-left text-xs font-semibold tracking-[0.08em] whitespace-nowrap text-muted uppercase"
          >
            {{ t('stability.compare') }}
          </th>
        </tr>
        <tr
          v-for="entry in references"
          :key="entry.id"
          class="last:*:pb-3"
        >
          <td class="py-1 pr-2 pl-4">
            <div class="flex min-w-0 items-center gap-2.5">
              <img
                :src="entry.image"
                alt=""
                class="size-5 shrink-0 object-contain"
                loading="lazy"
              >
              <span class="min-w-0">
                <span class="text-toned">{{ entry.name }}</span>
                {{ ' ' }}<span class="text-xs whitespace-nowrap text-dimmed">{{ t('stability.measuredIn', { name: entry.against.name }) }}</span>
                <span class="block text-xs whitespace-nowrap text-toned tabular-nums lg:hidden">
                  {{ entry.priceLabel }}
                  <DashboardCurrencyUnit
                    :name="entry.against.name"
                    :image="entry.against.image"
                  />
                </span>
              </span>
            </div>
          </td>
          <td class="hidden px-2 py-1 text-right whitespace-nowrap text-toned tabular-nums lg:table-cell">
            {{ entry.priceLabel }}
            <DashboardCurrencyUnit
              :name="entry.against.name"
              :image="entry.against.image"
            />
          </td>
          <td class="hidden md:table-cell" />
          <td class="px-1 py-1 text-right text-toned tabular-nums sm:px-2">
            {{ formatLoss(entry.drawdown) }}
          </td>
          <td class="hidden px-2 py-1 text-right text-toned tabular-nums sm:table-cell">
            {{ formatLoss(entry.worstDay) }}
          </td>
          <td
            class="py-1 pr-4 pl-2 text-right tabular-nums lg:pr-2"
            :class="changeClass(entry.change)"
          >
            {{ formatChange(entry.change) }}
          </td>
          <td class="hidden lg:table-cell" />
          <td class="hidden lg:table-cell" />
        </tr>
      </tbody>
    </table>
  </section>
</template>
