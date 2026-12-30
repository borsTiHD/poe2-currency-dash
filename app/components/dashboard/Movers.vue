<script setup lang="ts">
import type { RangeMode } from '~/composables/useDashboardSettings'
import type { MoverEntry, MoversResult } from '~/utils/movers'
import { formatChange, formatRateDisplay, formatTargetAmount } from '~/utils/rates'
import type { ExchangeType } from '~~/shared/types/poe'
import type { LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  movers: MoversResult | null
  range: RangeMode
  /** Changes from the provider's 7 day trend instead of snapshots. */
  external?: boolean
  /** Movers of all recorded categories, always from own snapshots. */
  allCategories?: boolean
  /** Recorded snapshots exist to recognise brief outliers. */
  outlierCheck?: boolean
  invertRate: boolean
  targetName: string
  targetAmount?: number
  provider: string
  window: { from: number, to: number } | null
  loading: boolean
  linkFor: (id: string, type: ExchangeType) => { path: string, query: Record<string, string> }
  layoutPage?: LayoutPage
}>()

const liquidOnly = defineModel<boolean>('liquidOnly', { required: true })
const hideOutliers = defineModel<boolean>('hideOutliers', { required: true })

const { t, locale } = useI18n()

const rangeLabel = computed(() => t(`recommendation.ranges.${props.range}`))
const external = computed(() => !props.allCategories && props.external)
const unitLabel = computed(() => props.invertRate
  ? t('movers.unitInverted', { amount: formatTargetAmount(props.targetAmount ?? 1), target: props.targetName })
  : t('movers.unit', { target: props.targetName }))

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString(locale.value, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

const sourceText = computed(() => {
  if (external.value) return t('movers.sourceExternal', { provider: props.provider })
  if (props.window) return t('movers.sourceSnapshots', { from: formatTime(props.window.from), to: formatTime(props.window.to) })
  return t('movers.sourceSnapshotsEmpty')
})

const columns = computed(() => [
  { key: 'rising', title: t('movers.rising'), icon: 'i-lucide-trending-up', iconClass: 'text-success', entries: props.movers?.rising ?? [] },
  { key: 'falling', title: t('movers.falling'), icon: 'i-lucide-trending-down', iconClass: 'text-error', entries: props.movers?.falling ?? [] }
])

const MAX_UNSETTLED_NAMES = 3
const unsettledText = computed(() => {
  const entries = props.movers?.unsettled ?? []
  if (!entries.length || !hideOutliers.value) return null
  const names = entries.slice(0, MAX_UNSETTLED_NAMES).map(entry => `${entry.name} (${formatChange(entry.change)})`).join(', ')
  const more = entries.length - MAX_UNSETTLED_NAMES
  return t('movers.unsettled', { names: more > 0 ? t('portfolio.namesMore', { names, more }) : names })
})

function changeClass(entry: MoverEntry): string {
  return entry.change > 0 ? 'text-success' : 'text-error'
}
</script>

<template>
  <section class="border border-default bg-elevated">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-default px-4 py-3">
      <div class="flex min-w-0 items-center gap-2.5">
        <UIcon
          name="i-lucide-activity"
          class="size-5 shrink-0 text-primary"
        />
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] whitespace-nowrap text-highlighted uppercase">
          {{ t('movers.title') }}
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
            :aria-label="t('movers.details')"
          />
          <template #content>
            <div class="max-w-sm space-y-2 p-3 text-xs leading-5">
              <p class="text-sm text-toned">
                {{ allCategories ? t('movers.descriptionAll') : t('movers.description') }}
              </p>
              <p class="text-muted">
                {{ sourceText }}
              </p>
              <p class="text-muted">
                {{ t('movers.liquidityHelp') }}
              </p>
              <p class="text-muted">
                {{ t('movers.unsettledHelp') }}
              </p>
              <p class="text-dimmed">
                {{ t('recommendation.disclaimer') }}
              </p>
            </div>
          </template>
        </UPopover>
      </div>
      <span class="min-w-0 truncate text-xs text-muted">{{ unitLabel }}</span>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
        <USwitch
          v-model="liquidOnly"
          size="sm"
          :label="t('movers.liquidOnly')"
        />
        <USwitch
          v-if="outlierCheck"
          v-model="hideOutliers"
          size="sm"
          :label="t('movers.hideOutliers')"
        />
      </div>
      <LayoutHideButton
        v-if="layoutPage"
        :page="layoutPage"
        section="movers"
      />
    </div>

    <UAlert
      v-if="outlierCheck && !hideOutliers"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="t('movers.outliersShownTitle')"
      :description="t('movers.outliersShown')"
      :actions="[{ label: t('movers.outliersHide'), color: 'neutral', variant: 'outline', onClick: () => { hideOutliers = true } }]"
      :ui="{ title: 'text-highlighted', description: 'text-toned' }"
      class="rounded-none border-b border-default"
    />

    <div
      v-if="loading && !movers"
      class="grid gap-px bg-(--ui-border) md:grid-cols-2"
    >
      <div
        v-for="column in 2"
        :key="column"
        class="space-y-2 bg-elevated p-4"
      >
        <USkeleton
          v-for="row in 5"
          :key="row"
          class="h-6 w-full"
        />
      </div>
    </div>

    <p
      v-else-if="!movers || movers.ranked === 0"
      class="px-4 py-6 text-sm text-muted"
    >
      {{ external ? t('movers.emptyExternal') : t('movers.emptySnapshots') }}
    </p>

    <div
      v-else
      class="grid gap-px bg-(--ui-border) md:grid-cols-2"
    >
      <div
        v-for="column in columns"
        :key="column.key"
        class="min-w-0 bg-elevated px-4 py-3"
      >
        <h3 class="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-[0.08em] text-muted uppercase">
          <UIcon
            :name="column.icon"
            class="size-4"
            :class="column.iconClass"
          />
          {{ column.title }}
        </h3>
        <p
          v-if="!column.entries.length"
          class="py-2 text-sm text-dimmed"
        >
          {{ t('movers.none') }}
        </p>
        <ol
          v-else
          class="divide-y divide-default"
        >
          <li
            v-for="entry in column.entries"
            :key="`${entry.type}:${entry.id}`"
          >
            <NuxtLink
              :to="linkFor(entry.id, entry.type)"
              class="flex items-center gap-2.5 py-1.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
              :aria-label="t('movers.open', { name: entry.name })"
            >
              <ItemIcon
                v-if="entry.image"
                :src="entry.image"
                :alt="entry.name"
                class="size-6 shrink-0 object-contain"
                loading="lazy"
              />
              <UIcon
                v-else
                name="i-lucide-coins"
                class="size-5 shrink-0 text-dimmed"
              />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-highlighted">{{ entry.name }}</span>
                <span
                  v-if="entry.hint"
                  class="block truncate text-xs text-dimmed"
                >{{ entry.hint }}</span>
                <span
                  v-if="entry.unsettled"
                  class="flex items-center gap-1 text-xs font-medium text-warning-700 dark:text-warning"
                >
                  <UIcon
                    name="i-lucide-triangle-alert"
                    class="size-3 shrink-0"
                  />
                  {{ t('movers.outlier') }}
                </span>
              </span>
              <span class="shrink-0 text-sm text-toned tabular-nums"><ConvertedMark
                :conversion="entry.conversion"
                :item-name="entry.name"
                :target-name="targetName"
                plain
              /> {{ formatRateDisplay(entry.rate) }}</span>
              <span
                class="w-16 shrink-0 text-right text-sm font-semibold tabular-nums"
                :class="changeClass(entry)"
              >
                {{ formatChange(entry.change) }}
              </span>
              <DashboardWatchlistToggle
                :id="entry.id"
                :type="entry.type"
                :name="entry.name"
                :image="entry.image"
              />
            </NuxtLink>
          </li>
        </ol>
      </div>
    </div>

    <div
      v-if="unsettledText"
      class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-default px-4 py-2 text-xs text-muted"
    >
      <span>{{ unsettledText }}</span>
      <UButton
        color="neutral"
        variant="link"
        size="xs"
        class="p-0"
        :label="t('movers.outliersShow')"
        @click="hideOutliers = false"
      />
    </div>
    <p
      v-if="movers && movers.hiddenIlliquid > 0"
      class="border-t border-default px-4 py-2 text-xs text-dimmed"
    >
      {{ t(allCategories ? 'movers.hiddenAll' : 'movers.hiddenIlliquid', { count: movers.hiddenIlliquid }) }}
    </p>
  </section>
</template>
