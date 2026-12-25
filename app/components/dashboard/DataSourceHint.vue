<script setup lang="ts">
import type { RangeMode } from '~/composables/useDashboardSettings'
import { describeHistorySource } from '~/utils/historySource'
import { DATA_INFO_NAV_LINK } from '~/utils/navigation'
import { isGggPriceSource } from '~/utils/priceSource'
import { DEFAULT_SNAPSHOT_INTERVAL_MINUTES, formatSnapshotIntervalLabel } from '~~/shared/types/constants'
import type { ExchangeType } from '~~/shared/types/poe'

const props = defineProps<{
  range: RangeMode
  provider: string
  snapshotCount: number
  calculatedCount?: number
  availableFrom?: number
  intervalMinutes?: number
  demo?: boolean
  tracked?: boolean
  external?: boolean
  pending?: boolean
  league?: string
  type?: ExchangeType
}>()

const { t, locale } = useI18n()
const { exchangeProvider, exchangeCacheMinutes, tradeIntervalMinutes, tradePriceMethod, tradePriceSampleSize, tradeMinListingAgeSeconds } = useAppFeatures()
const demoBuild = useDemoBuild()
const gggPrices = computed(() => isGggPriceSource(props.provider))
const demoFixture = useDemoFixtureInfo()
const recording = useRecording()
const notRecorded = computed(() => !demoBuild && Boolean(props.league && props.type) && recording.isNotRecorded(props.league!, props.type!))
const pairLabel = computed(() => props.type ? { category: recording.categoryName(props.type), league: props.league ?? '' } : { category: '', league: '' })

const info = computed(() => describeHistorySource({
  range: props.range,
  demo: Boolean(props.demo),
  external: Boolean(props.external),
  snapshotCount: props.snapshotCount,
  availableFrom: props.availableFrom,
  intervalMinutes: props.intervalMinutes
}))

const tradeIntervalLabel = computed(() => formatSnapshotIntervalLabel(tradeIntervalMinutes.value))
const intervalLabel = computed(() =>
  formatSnapshotIntervalLabel(props.intervalMinutes ?? DEFAULT_SNAPSHOT_INTERVAL_MINUTES)
)

const coverageDate = computed(() => {
  const from = info.value.coverageFrom
  if (from === undefined) return null
  return new Date(from).toLocaleString(locale.value, { dateStyle: 'medium', timeStyle: 'short' })
})

const calculatedNote = computed(() => {
  if (demoBuild || props.demo || !props.calculatedCount) return null
  return t('dataSource.calculated', {
    count: props.calculatedCount.toLocaleString(locale.value),
    total: props.snapshotCount.toLocaleString(locale.value)
  })
})

const icon = computed(() => {
  if (demoBuild) return 'i-lucide-flask-conical'
  switch (info.value.kind) {
    case 'external': return 'i-lucide-globe'
    case 'demo': return 'i-lucide-flask-conical'
    default: return 'i-lucide-database'
  }
})

const title = computed(() => {
  if (demoBuild) return t('dataSource.demoTitle')
  switch (info.value.kind) {
    case 'external': return t('dataSource.externalTitle', { provider: props.provider })
    case 'demo': return t('dataSource.demoTitle')
    default: return props.tracked ? t('dataSource.trackedTitle') : t('dataSource.snapshotsTitle')
  }
})

const detail = computed(() => {
  const { kind, hasSnapshots, partialCoverage } = info.value
  if (kind === 'external') {
    if (notRecorded.value) return t('dataSource.externalNotRecorded', pairLabel.value)
    return hasSnapshots || props.pending ? t('dataSource.externalNotCovered') : t('dataSource.externalNoSnapshots')
  }
  if (kind === 'demo') return t('dataSource.demoDetail')
  if (notRecorded.value) return t('dataSource.snapshotsNotRecorded', pairLabel.value)
  if (!coverageDate.value) return t('dataSource.snapshotsDetailNoDate')
  return partialCoverage
    ? t('dataSource.snapshotsPartial', { date: coverageDate.value })
    : t('dataSource.snapshotsDetail', { date: coverageDate.value })
})
</script>

<template>
  <div
    class="mt-2 flex max-w-80 items-start gap-1.5 text-xs leading-5 text-muted"
    :class="notRecorded ? '' : 'layout-hint'"
  >
    <UIcon
      :name="icon"
      class="mt-0.5 size-3.5 shrink-0"
      :class="notRecorded ? 'text-warning' : info.kind === 'external' ? 'text-info' : 'text-primary'"
    />
    <p class="min-w-0">
      <span class="font-medium text-toned">{{ title }}</span>
      <span> · {{ detail }}</span>
      <span v-if="calculatedNote && info.kind === 'snapshots'">{{ ` ${calculatedNote}` }}</span>
    </p>
    <UPopover
      mode="hover"
      :open-delay="150"
      :content="{ side: 'bottom', align: 'end' }"
    >
      <UButton
        color="neutral"
        variant="ghost"
        size="xs"
        icon="i-lucide-circle-help"
        class="-my-1 shrink-0"
        :aria-label="t('dataSource.helpTitle')"
      />
      <template #content>
        <div class="max-w-sm space-y-2 p-3 text-xs leading-5">
          <p class="text-sm font-medium text-highlighted">
            {{ t('dataSource.helpTitle') }}
          </p>
          <p class="text-muted">
            <span class="font-medium text-toned">{{ t('dataSource.helpLiveLabel') }}</span>
            {{ demoBuild
              ? tracked ? t('demoBuild.helpLiveTracked') : t('demoBuild.helpLive', { date: demoFixture.date.value, league: demoFixture.league, provider })
              : tracked ? t('dataSource.helpLiveTracked') : gggPrices ? t('dataSource.helpLiveGgg') : t('dataSource.helpLive', { provider, minutes: exchangeCacheMinutes }) }}
          </p>
          <p
            v-if="!tracked && !demoBuild"
            class="text-muted"
            :class="info.kind === 'external' ? 'border-l-2 border-info pl-2' : ''"
          >
            <span class="font-medium text-toned">{{ t('dataSource.helpExternalLabel') }}</span>
            {{ t('dataSource.helpExternal', { provider: exchangeProvider }) }}
          </p>
          <p
            class="text-muted"
            :class="info.kind === 'snapshots' || info.kind === 'demo' ? 'border-l-2 border-primary pl-2' : ''"
          >
            <span class="font-medium text-toned">{{ t('dataSource.helpSnapshotsLabel') }}</span>
            {{ demoBuild
              ? t('demoBuild.helpSnapshots')
              : tracked
                ? t('dataSource.helpSnapshotsTracked', { interval: intervalLabel, tradeInterval: tradeIntervalLabel })
                : t('dataSource.helpSnapshots', { interval: intervalLabel }) }}
          </p>
          <p
            v-if="calculatedNote"
            class="text-muted"
          >
            <span class="font-medium text-toned">{{ t('dataSource.helpCalculatedLabel') }}</span>
            {{ t('dataSource.helpCalculated') }}
          </p>
          <p
            v-if="!demoBuild"
            class="text-muted"
            :class="notRecorded ? 'border-l-2 border-warning pl-2' : ''"
          >
            <span class="font-medium text-toned">{{ t('dataSource.helpRecordedLabel') }}</span>
            {{ t('dataSource.helpRecorded', { leagues: recording.summary.value.leagues, types: recording.summary.value.types }) }}
          </p>
          <p
            v-if="tracked"
            class="text-muted"
          >
            <span class="font-medium text-toned">{{ t('dataSource.helpTrackedPriceLabel') }}</span>
            {{ t('dataSource.helpTrackedPrice', { sample: tradePriceSampleSize, method: t(`dataSource.priceMethod.${tradePriceMethod}`) }) }}
            <template v-if="tradeMinListingAgeSeconds > 0">
              {{ t('dataSource.helpTrackedRecent', { seconds: tradeMinListingAgeSeconds }) }}
            </template>
          </p>
          <p class="text-dimmed">
            {{ demoBuild ? t('demoBuild.helpScope') : t('dataSource.helpScope') }}
          </p>
          <ULink
            :to="DATA_INFO_NAV_LINK.to"
            class="inline-block underline underline-offset-4 hover:text-highlighted"
          >{{ t('conversion.more') }}</ULink>
        </div>
      </template>
    </UPopover>
  </div>
</template>
