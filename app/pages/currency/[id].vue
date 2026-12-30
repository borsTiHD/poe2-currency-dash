<script setup lang="ts">
import { formatChange, formatCompact, formatRateDisplay } from '~/utils/rates'
import { useCurrencyDetail } from '~/composables/useCurrencyDetail'
import { useGggItemExchange } from '~/composables/usePoeApi'
import type { ExchangeType, GggItemExchangePartner } from '~~/shared/types/poe'
import { isUniqueItemType } from '~~/shared/types/constants'
import { DATA_INFO_NAV_LINK } from '~/utils/navigation'
import { priceConversion } from '~~/shared/utils/priceOrigin'
import { TYPICAL_CURRENCY_ID_SET } from '~~/shared/utils/typicalCurrencies'

const { t } = useI18n()
const demoBuild = useDemoBuild()
const demoFixture = useDemoFixtureInfo()
const {
  currencyId,
  league,
  type,
  targetId,
  targetAmount,
  rateAmount,
  rateAmountLabel,
  range,
  invert,
  interval,
  indicators,
  demoMode,
  demoAvailable,
  exchangeQuery,
  historyQuery,
  historySince,
  lineById,
  crossRate,
  currencyLine,
  targetLine,
  targetName,
  targetOptions,
  rangeOptions,
  series,
  rangeChange,
  rangeSparkline,
  rateInTarget,
  inverseRate,
  primaryCurrencyName,
  provider,
  isTrackedType,
  dataSourceName,
  sparklineWindowHours,
  externalSparkline,
  loading,
  notFound
} = useCurrencyDetail()

const logScale = ref(false)
const { isHidden } = useLayoutPreferences()
const { gggExchangeEnabled } = useAppFeatures()
const gggEnabled = computed(() => gggExchangeEnabled.value
  && !demoBuild
  && !isTrackedType.value
  && !isUniqueItemType(type.value)
  && Boolean(currencyLine.value)
  && !isHidden('detail', 'ggg'))
const gggQuery = useGggItemExchange({ league, type, id: currencyId, range, enabled: gggEnabled })
const gggData = gggQuery.currentData
const showGgg = computed(() => gggEnabled.value && gggData.value?.status !== 'unmapped' && gggData.value?.status !== 'disabled')

function gggProviderRate(partner: GggItemExchangePartner): number | null {
  if (!partner.id) return null
  return partner.type === type.value || TYPICAL_CURRENCY_ID_SET.has(partner.id) ? crossRate(partner.id) : null
}

function gggPartnerLink(partnerType: ExchangeType, id: string) {
  return { path: `/currency/${encodeURIComponent(id)}`, query: { league: league.value, type: partnerType, range: range.value } }
}
const { origin: conversionOrigin, direct: conversionDirect } = useConversionTexts()
const conversion = computed(() => currencyLine.value && targetLine.value ? priceConversion(currencyLine.value, targetLine.value) : null)
const conversionContext = computed(() => ({ itemName: coinName.value, targetName: targetName.value }))
const originText = computed(() => {
  if (conversion.value) return conversionOrigin(conversion.value, conversionContext.value)
  const item = currencyLine.value
  const target = targetLine.value
  const direct = item && target && item.id !== target.id && (item.tradeCurrency === target.id || target.tradeCurrency === item.id)
  return direct ? t('conversion.directPrice', { item: coinName.value, target: targetName.value }) : null
})
const directText = computed(() => conversion.value ? conversionDirect(conversion.value, conversionContext.value) : null)
const coinName = computed(() => currencyLine.value?.name ?? currencyId.value)
const typeLabel = computed(() => t(`categories.${type.value}`))
const rangeLabel = computed(() => range.value === 'all' ? t('common.allTime') : range.value)
const hasPair = computed(() => Boolean(currencyLine.value && targetLine.value))
const errorMessage = computed(() => {
  const err = exchangeQuery.error.value as { statusCode?: number, statusMessage?: string, message?: string } | null
  if (!err) return null
  if (err.statusCode === 429) return t('errors.currencyRateLimit')
  return err.statusMessage || err.message || t('errors.currencyLoadFailed')
})

const darkScope = 'dark'
const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'
const metricLabel = 'font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase'

function changeClass(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value === 0) return 'text-muted'
  return value > 0 ? 'text-success' : 'text-error'
}
</script>

<template>
  <div>
    <section
      :class="darkScope"
      class="relative isolate overflow-hidden border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    >
      <ItemIcon
        v-if="currencyLine?.image"
        :fallback="false"
        :src="currencyLine.image"
        aria-hidden="true"
        class="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-80 -translate-y-1/2 object-contain opacity-[0.07] select-none"
      />
      <UContainer class="space-y-5 py-5">
        <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
          <NuxtLink
            to="/"
            class="inline-flex items-center gap-1.5 font-medium text-muted transition-colors hover:text-highlighted"
          >
            <UIcon
              name="i-lucide-arrow-left"
              class="size-3.5"
            />
            {{ t('detail.backToMarket') }}
          </NuxtLink>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted">
            <span class="inline-flex items-center gap-1.5">
              <span
                class="size-1.5 rounded-full"
                :class="exchangeQuery.isError.value ? 'bg-error' : demoBuild ? 'bg-warning' : 'bg-success'"
              />
              {{ exchangeQuery.isError.value ? t('market.feedUnavailable') : demoBuild ? t('demoBuild.feedLabelShort', { date: demoFixture.date.value }) : t('market.liveViaCache') }}
            </span>
            <span class="font-mono text-[11px]">{{ dataSourceName }}</span>
          </div>
        </div>

        <div class="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div class="flex min-w-0 items-center gap-4">
            <div class="relative flex size-18 shrink-0 items-center justify-center border border-(--cabinet-rule) bg-default">
              <ItemIcon
                v-if="currencyLine?.image"
                :src="currencyLine.image"
                :alt="coinName"
                class="size-12 object-contain"
                loading="lazy"
              />
              <UIcon
                v-else
                name="i-lucide-coins"
                class="size-7 text-dimmed"
              />
            </div>
            <div class="min-w-0 space-y-1">
              <div class="flex min-w-0 items-center gap-2">
                <h1 class="truncate font-condensed text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">
                  {{ coinName }}
                </h1>
                <DashboardWatchlistToggle
                  v-if="currencyLine"
                  :id="currencyId"
                  :type="type"
                  :name="coinName"
                  :image="currencyLine.image"
                  size="sm"
                />
                <DashboardAlertButton
                  v-if="currencyLine && league && currencyId !== targetId"
                  :league="league"
                  :type="type"
                  :item-id="currencyId"
                  :name="coinName"
                  :image="currencyLine.image"
                  :target-id="targetId"
                  :target-name="targetName"
                  :rate="rateInTarget"
                />
              </div>
              <p class="text-xs text-muted">
                {{ league || t('common.noLeague') }} · {{ typeLabel }} · <span class="font-mono text-primary">{{ t('stats.catalogueNo', { id: currencyId }) }}</span>
              </p>
              <UButton
                v-if="currencyLine?.tradeUrl"
                :to="currencyLine.tradeUrl"
                target="_blank"
                rel="noopener noreferrer"
                icon="i-lucide-external-link"
                size="xs"
                color="neutral"
                variant="outline"
                :label="t('detail.openTrade')"
              />
            </div>
          </div>

          <div
            v-if="!exchangeQuery.isError.value && !notFound"
            class="flex flex-wrap items-end gap-x-6 gap-y-4"
          >
            <div class="w-full sm:w-64">
              <label :class="fieldLabel">{{ t('detail.compareWith') }}</label>
              <UFieldGroup class="flex w-full">
                <USelectMenu
                  v-model="targetId"
                  :items="targetOptions"
                  value-key="value"
                  label-key="label"
                  :loading="exchangeQuery.isLoading.value"
                  :placeholder="t('detail.selectComparison')"
                  searchable
                  class="min-w-0 flex-1"
                />
                <DashboardTargetAmountInput
                  v-if="invert"
                  v-model="targetAmount"
                  class="w-20 shrink-0"
                />
              </UFieldGroup>
            </div>
            <div>
              <span :class="fieldLabel">{{ t('detail.timeRange') }}</span>
              <DashboardRangeSelect
                v-model="range"
                :options="rangeOptions"
                :label="t('detail.timeRange')"
              />
              <DashboardDataSourceHint
                :range="range"
                :provider="provider"
                :tracked="isTrackedType"
                :external="externalSparkline"
                :snapshot-count="historyQuery.data.value?.snapshotCount ?? 0"
                :calculated-count="historyQuery.data.value?.calculatedCount"
                :available-from="historyQuery.data.value?.availableFrom"
                :interval-minutes="historyQuery.data.value?.snapshotIntervalMinutes"
                :demo="demoMode"
                :pending="historyQuery.isPending.value"
                :league="league"
                :type="type"
              />
            </div>
          </div>
        </div>

        <div
          v-if="!exchangeQuery.isError.value && !notFound"
          class="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-default pt-3 text-xs text-muted"
        >
          <DashboardRateDirectionSwitch
            v-model="invert"
            :amount="targetAmount"
            :target-name="targetName"
            :target-image="targetLine?.image"
          />
          <label
            v-if="demoAvailable"
            class="inline-flex cursor-pointer items-center gap-2 select-none"
          >
            <USwitch
              v-model="demoMode"
              size="xs"
              :ui="{ base: 'ring-1 ring-accented data-[state=unchecked]:bg-(--ui-border-accented)' }"
            />
            <span class="inline-flex items-center gap-1.5">
              <UIcon
                v-if="demoMode && historyQuery.isLoading.value"
                name="i-lucide-loader-circle"
                class="size-3.5 animate-spin text-primary"
              />
              {{ demoMode && historyQuery.isLoading.value ? t('detail.preparingDemo') : t('detail.demoHistory') }}
            </span>
          </label>
          <div class="sm:ml-auto">
            <LayoutCustomizer page="detail" />
          </div>
        </div>
      </UContainer>
    </section>

    <UContainer class="space-y-6 py-6 lg:space-y-8 lg:py-8">
      <UAlert
        v-if="exchangeQuery.isError.value"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="t('market.exchangeErrorTitle')"
        :description="errorMessage ?? undefined"
      />

      <DashboardMissingItem
        v-else-if="notFound"
        :id="currencyId"
        :key="currencyId"
        :type="type"
        :league="league"
      />

      <div
        v-else-if="exchangeQuery.isLoading.value && !hasPair"
        class="flex items-center justify-center gap-2 border border-default bg-elevated py-14 text-sm text-muted"
      >
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        {{ t('detail.loadingCurrency') }}
      </div>

      <template v-else>
        <div
          v-if="hasPair && !isHidden('detail', 'rates')"
          class="group relative grid border border-t-2 border-default border-t-primary bg-elevated sm:grid-cols-2 xl:grid-cols-4"
        >
          <div class="absolute top-1 right-1 transition-opacity lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100">
            <LayoutHideButton
              page="detail"
              section="rates"
            />
          </div>
          <div class="space-y-2 border-default p-4 sm:border-r sm:p-5">
            <p :class="metricLabel">
              {{ t('detail.oneCoin', { coin: coinName }) }}
            </p>
            <p class="flex items-baseline gap-1.5">
              <span
                v-if="conversion"
                class="text-xl leading-none text-info"
                aria-hidden="true"
              >≈</span>
              <span class="text-3xl leading-none font-semibold tracking-tight text-highlighted">{{ rateInTarget !== null ? formatRateDisplay(rateInTarget) : '—' }}</span>
              <span class="truncate text-sm text-muted">{{ targetName }}</span>
            </p>
          </div>

          <div class="space-y-2 border-t border-default p-4 sm:border-t-0 sm:p-5 xl:border-r">
            <p :class="metricLabel">
              {{ t('detail.oneTarget', { amount: rateAmountLabel, target: targetName }) }}
            </p>
            <p class="flex items-baseline gap-1.5">
              <span
                v-if="conversion"
                class="text-xl leading-none text-info"
                aria-hidden="true"
              >≈</span>
              <span class="text-3xl leading-none font-semibold tracking-tight text-highlighted">{{ inverseRate !== null ? formatRateDisplay(inverseRate) : '—' }}</span>
              <span class="truncate text-sm text-muted">{{ coinName }}</span>
            </p>
          </div>

          <div class="space-y-2 border-t border-default p-4 sm:border-r sm:p-5 xl:border-t-0">
            <p :class="metricLabel">
              {{ t('detail.rangeChange', { range: rangeLabel }) }}
            </p>
            <div class="flex items-center justify-between gap-3">
              <span
                class="text-3xl leading-none font-semibold tracking-tight"
                :class="changeClass(rangeChange)"
              >
                {{ formatChange(rangeChange) }}
              </span>
              <DashboardSparkline
                v-if="rangeSparkline?.length"
                :values="rangeSparkline"
                :positive="(rangeChange ?? 0) >= 0"
                :width="96"
                :height="32"
                class="shrink-0"
              />
            </div>
          </div>

          <div class="space-y-2 border-t border-default p-4 sm:p-5 xl:border-t-0">
            <p :class="metricLabel">
              {{ isTrackedType ? t('detail.listings') : t('detail.tradedVolume') }}
            </p>
            <p
              v-if="isTrackedType"
              class="flex items-baseline gap-1.5"
            >
              <span class="text-3xl leading-none font-semibold tracking-tight text-highlighted">{{ formatCompact(currencyLine?.listingCount) }}</span>
            </p>
            <p
              v-else
              class="flex items-baseline gap-1.5"
            >
              <span class="text-3xl leading-none font-semibold tracking-tight text-highlighted">{{ formatCompact(currencyLine?.volumePrimaryValue) }}</span>
              <span
                v-if="primaryCurrencyName"
                class="truncate text-sm text-muted"
              >{{ t('detail.inCurrency', { currency: primaryCurrencyName }) }}</span>
            </p>
          </div>

          <div
            v-if="originText"
            class="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-default px-4 py-3 text-xs leading-5 text-muted sm:col-span-2 sm:px-5 xl:col-span-4"
          >
            <span
              class="font-semibold"
              :class="conversion ? 'text-info' : 'text-toned'"
            >{{ conversion ? `≈ ${t('conversion.title')}` : t('conversion.directTitle') }}</span>
            <span>{{ originText }}</span>
            <span
              v-if="directText"
              class="text-toned"
            >{{ directText }}</span>
            <NuxtLink
              :to="`${DATA_INFO_NAV_LINK.to}#converted`"
              class="underline underline-offset-4 hover:text-highlighted"
            >{{ t('conversion.more') }}</NuxtLink>
          </div>
        </div>

        <DashboardChartSection
          v-model:log-scale="logScale"
          v-model:interval="interval"
          v-model:indicators="indicators"
          :series="series"
          :range="range"
          :target-name="targetName"
          :target-amount="rateAmount"
          :display-unit="invert ? t('common.selectedCurrency') : targetName"
          :invert-rate="invert"
          :provider="provider"
          :tracked="isTrackedType"
          :external="externalSparkline"
          :sparkline-window-hours="sparklineWindowHours"
          :snapshot-interval-minutes="historyQuery.data.value?.snapshotIntervalMinutes"
          :data-start="historySince"
          allow-candles
          show-change
          :demo-mode="demoMode"
          :demo-preparing="demoMode && historyQuery.isLoading.value"
          :loading="loading"
          :extreme-selected="[]"
          :volume-unit="primaryCurrencyName"
          :line-by-id="lineById"
          layout-page="detail"
        />

        <DashboardGggExchange
          v-if="showGgg"
          :data="gggData"
          :loading="gggQuery.isLoading.value"
          :error="gggQuery.isError.value"
          :range="range"
          :item-name="coinName"
          :league="league"
          :provider-rate="gggProviderRate"
          :rate-in-target="rateInTarget"
          :target-name="targetName"
          :link-for="gggPartnerLink"
          layout-page="detail"
        />

        <LayoutHiddenNotice
          v-if="hasPair"
          page="detail"
        />
      </template>
    </UContainer>
  </div>
</template>
