<script setup lang="ts">
import type { ExchangeType, GggItemExchangePartner, GggItemExchangeResponse } from '~~/shared/types/poe'
import type { RangeMode } from '~~/shared/types/constants'
import type { LayoutPage } from '~/utils/layoutSections'
import { formatChange, formatChartNumber, formatCompact, formatSwing } from '~/utils/rates'

const props = defineProps<{
  data: GggItemExchangeResponse | undefined
  loading: boolean
  error: boolean
  range: RangeMode
  itemName: string
  league: string
  /** Provider cross rate (partner units per 1 item) for comparison, null when the partner is not priced here. */
  providerRate: (partner: GggItemExchangePartner) => number | null
  /** Target units per 1 item, to show the traded volume in the comparison currency. */
  rateInTarget: number | null
  targetName: string
  linkFor: (type: ExchangeType, id: string) => { path: string, query: Record<string, string> }
  layoutPage?: LayoutPage
}>()

const { t, locale } = useI18n()

const activeIndex = ref<number | null>(null)

const rangeLabel = computed(() => props.range === 'all' ? t('common.allTime') : props.range)
const volume = computed(() => props.data?.status === 'ok' ? props.data.volume : [])
const maxVolume = computed(() => volume.value.reduce((most, bucket) => Math.max(most, bucket.v), 0))
const activeBucket = computed(() => activeIndex.value === null ? null : volume.value[activeIndex.value] ?? null)
const daily = computed(() => props.data?.resolution === 'day')

const totalInTarget = computed(() => {
  const total = props.data?.totalVolume ?? 0
  return props.rateInTarget !== null && total > 0 ? total * props.rateInTarget : null
})

const recentStats = computed(() => {
  const recent = props.data?.recent
  if (!recent) return null
  const hours = t('gggExchange.tradedHours', { hours: recent.tradedHours, total: recent.coveredHours })
  const value = recent.stock !== null && props.rateInTarget !== null ? recent.stock * props.rateInTarget : null
  return {
    stock: recent.stock === null ? '–' : formatCompact(recent.stock),
    stockHint: value !== null ? `≈ ${formatCompact(value)} ${props.targetName}` : null,
    swing: recent.swing === null ? '–' : formatSwing(recent.swing),
    swingHint: hours
  }
})

const latestHourLabel = computed(() => {
  const hour = props.data?.latestHour
  if (!hour) return null
  return new Date(hour + 3_600_000).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
})

const partners = computed(() => {
  const data = props.data
  if (!data || data.status !== 'ok') return []
  const total = data.partners.reduce((sum, partner) => sum + partner.volumeSelf, 0)
  return data.partners.map((partner) => {
    const provider = props.providerRate(partner)
    const deviation = provider !== null && provider > 0 && partner.recentRate !== null ? (partner.recentRate / provider - 1) * 100 : null
    return {
      ...partner,
      share: total > 0 ? partner.volumeSelf / total * 100 : 0,
      inverse: partner.rate > 0 ? 1 / partner.rate : null,
      provider,
      deviation,
      link: partner.id && partner.type ? props.linkFor(partner.type, partner.id) : null
    }
  })
})

function bucketLabel(t0: number): string {
  return daily.value
    ? new Date(t0).toLocaleDateString(locale.value, { dateStyle: 'medium', timeZone: 'UTC' })
    : new Date(t0).toLocaleString(locale.value, { dateStyle: 'short', timeStyle: 'short' })
}

function barHeight(value: number): string {
  return maxVolume.value > 0 ? `${Math.max(2, value / maxVolume.value * 100)}%` : '0'
}

function onChartKey(event: KeyboardEvent) {
  const last = volume.value.length - 1
  if (last < 0) return
  if (event.key === 'ArrowLeft') activeIndex.value = Math.max(0, (activeIndex.value ?? last + 1) - 1)
  else if (event.key === 'ArrowRight') activeIndex.value = Math.min(last, (activeIndex.value ?? -1) + 1)
  else return
  event.preventDefault()
}

function deviationClass(value: number | null): string {
  if (value === null || Math.abs(value) < 5) return 'text-muted'
  return 'text-warning'
}
</script>

<template>
  <section class="border border-default bg-elevated">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <UIcon
          name="i-lucide-arrow-left-right"
          class="size-5 shrink-0 text-primary"
        />
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] whitespace-nowrap text-highlighted uppercase">
          {{ t('gggExchange.title') }}
        </h2>
        <span class="font-condensed text-xs font-semibold tracking-[0.12em] whitespace-nowrap text-primary uppercase">
          {{ rangeLabel }}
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
            :aria-label="t('gggExchange.details')"
          />
          <template #content>
            <div class="max-w-sm space-y-2 p-3 text-xs leading-5">
              <p class="text-sm text-toned">
                {{ t('gggExchange.description') }}
              </p>
              <p class="text-muted">
                {{ t('gggExchange.helpRates') }}
              </p>
              <p class="text-muted">
                {{ t('gggExchange.helpProvider') }}
              </p>
              <p class="text-muted">
                {{ t('gggExchange.helpStock') }}
              </p>
              <p class="text-muted">
                {{ t('gggExchange.helpSwing') }}
              </p>
            </div>
          </template>
        </UPopover>
      </div>
      <span
        v-if="latestHourLabel"
        class="layout-hint min-w-0 truncate text-xs text-muted"
      >{{ t('gggExchange.until', { time: latestHourLabel }) }}</span>
      <LayoutHideButton
        v-if="layoutPage"
        :page="layoutPage"
        section="ggg"
        class="sm:ml-auto"
      />
    </div>

    <div
      v-if="loading && !data"
      class="space-y-3 p-4"
    >
      <USkeleton class="h-24 w-full" />
      <USkeleton class="h-32 w-full" />
    </div>
    <p
      v-else-if="error"
      class="p-4 text-sm text-muted"
    >
      {{ t('gggExchange.loadFailed') }}
    </p>
    <p
      v-else-if="data?.status === 'notRecorded'"
      class="p-4 text-sm text-muted"
    >
      {{ t('gggExchange.notRecorded', { league }) }}
    </p>
    <p
      v-else-if="data && data.status !== 'ok'"
      class="p-4 text-sm text-muted"
    >
      {{ t('gggExchange.empty', { item: itemName }) }}
    </p>

    <div
      v-else-if="data"
      class="grid gap-px bg-(--ui-border) lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      <div class="space-y-3 bg-elevated p-4">
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div>
            <p class="font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              {{ t('gggExchange.tradedVolume') }}
            </p>
            <p class="text-lg font-semibold text-highlighted tabular-nums">
              {{ formatCompact(data.totalVolume) }}
              <span class="text-sm font-normal text-muted">{{ itemName }}</span>
            </p>
            <p
              v-if="totalInTarget !== null"
              class="text-xs text-muted tabular-nums"
            >
              ≈ {{ formatCompact(totalInTarget) }} {{ targetName }}
            </p>
          </div>
          <p class="text-xs text-muted">
            {{ daily ? t('gggExchange.perDay') : t('gggExchange.perHour') }}
          </p>
        </div>

        <div
          class="relative outline-none focus-visible:ring-2 focus-visible:ring-primary"
          tabindex="0"
          role="img"
          :aria-label="t('gggExchange.chartAria', { total: formatCompact(data.totalVolume), item: itemName, buckets: volume.length })"
          @keydown="onChartKey"
          @mouseleave="activeIndex = null"
          @blur="activeIndex = null"
        >
          <div class="flex h-28 items-end gap-px border-b border-default">
            <div
              v-for="(bucket, index) in volume"
              :key="bucket.t"
              class="flex h-full min-w-0 flex-1 items-end"
              :class="activeIndex === index ? 'bg-accented/60' : ''"
              @mouseenter="activeIndex = index"
            >
              <div
                class="w-full rounded-t-[2px] bg-primary/75"
                :style="{ height: barHeight(bucket.v) }"
              />
            </div>
          </div>
          <div class="flex justify-between pt-0.5 text-[10px] text-dimmed">
            <span>{{ volume.length ? bucketLabel(volume[0]!.t) : '' }}</span>
            <span>{{ volume.length ? bucketLabel(volume[volume.length - 1]!.t) : '' }}</span>
          </div>
        </div>
        <p
          class="min-h-4 text-xs"
          aria-live="polite"
        >
          <template v-if="activeBucket">
            <span class="font-medium text-highlighted">{{ bucketLabel(activeBucket.t) }}</span>
            <span class="text-muted"> · {{ formatCompact(activeBucket.v) }} {{ itemName }}</span>
          </template>
          <span
            v-else
            class="layout-hint text-dimmed"
          >{{ daily ? t('gggExchange.hoverDaily') : t('gggExchange.hover') }}</span>
        </p>

        <dl
          v-if="recentStats"
          class="grid grid-cols-2 gap-4 border-t border-default pt-3 tabular-nums"
        >
          <div>
            <dt class="font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              {{ t('gggExchange.stock') }}
            </dt>
            <dd class="text-lg font-semibold text-highlighted">
              {{ recentStats.stock }}
            </dd>
            <dd
              v-if="recentStats.stockHint"
              class="text-xs text-muted"
            >
              {{ recentStats.stockHint }}
            </dd>
          </div>
          <div>
            <dt class="font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
              {{ t('gggExchange.swing') }}
            </dt>
            <dd class="text-lg font-semibold text-highlighted">
              {{ recentStats.swing }}
            </dd>
            <dd class="text-xs text-muted">
              {{ recentStats.swingHint }}
            </dd>
          </div>
        </dl>
      </div>

      <div class="bg-elevated">
        <p class="px-4 pt-3 font-condensed text-[11px] font-semibold tracking-[0.12em] text-muted uppercase">
          {{ t('gggExchange.partners') }}
        </p>
        <ul class="divide-y divide-default">
          <li
            v-for="partner in partners"
            :key="partner.metadataId"
            class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)]"
          >
            <div class="flex min-w-0 items-center gap-2">
              <img
                v-if="partner.image"
                :src="partner.image"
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
                  v-if="partner.link"
                  :to="partner.link"
                  class="block truncate text-sm font-medium text-highlighted hover:text-primary"
                >
                  {{ partner.name }}
                </NuxtLink>
                <span
                  v-else
                  class="block truncate text-sm font-medium text-highlighted"
                >{{ partner.name }}</span>
                <div class="mt-1 flex items-center gap-2">
                  <div class="h-1 w-16 bg-accented">
                    <div
                      class="h-full bg-primary/75"
                      :style="{ width: `${partner.share}%` }"
                    />
                  </div>
                  <span class="text-[11px] text-muted tabular-nums">{{ t('gggExchange.share', { percent: Math.round(partner.share) }) }}</span>
                </div>
              </div>
            </div>
            <div class="text-right text-xs tabular-nums sm:text-left">
              <p class="text-sm text-highlighted">
                {{ formatChartNumber(partner.rate) }}
                <span class="text-xs text-muted">{{ t('gggExchange.perItem', { item: itemName }) }}</span>
              </p>
              <p
                v-if="partner.inverse !== null"
                class="text-muted"
              >
                {{ t('gggExchange.inverse', { partner: partner.name, value: formatChartNumber(partner.inverse), item: itemName }) }}
              </p>
            </div>
            <div class="col-span-2 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums sm:col-span-1 sm:flex-col">
              <span v-if="partner.low !== null && partner.high !== null">
                {{ t('gggExchange.span', { low: formatChartNumber(partner.low), high: formatChartNumber(partner.high) }) }}
              </span>
              <span v-if="partner.recentRate !== null">
                {{ t('gggExchange.recent', { value: formatChartNumber(partner.recentRate) }) }}
                <span
                  v-if="partner.deviation !== null"
                  :class="deviationClass(partner.deviation)"
                >({{ t('gggExchange.vsProvider', { change: formatChange(partner.deviation) }) }})</span>
              </span>
              <span>{{ t('gggExchange.volume', { value: formatCompact(partner.volumeSelf), hours: partner.hours }) }}</span>
            </div>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
