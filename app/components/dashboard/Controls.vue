<script setup lang="ts">
import { isGggPriceSource } from '~/utils/priceSource'
import type { ExchangeType } from '~~/shared/types/poe'
import type { RangeMode } from '~/composables/useDashboardSettings'
import { TRACKED_ITEMS_TYPE } from '~~/shared/types/constants'
import { ALL_CATEGORIES, type DashboardScope } from '~/utils/dashboardItems'

interface SelectOption {
  label: string
  value?: string
  avatar?: { src: string, alt: string }
  description?: string
  disabled?: boolean
  type?: 'label' | 'separator'
}

interface TypeOption {
  label: string
  value?: DashboardScope
  type?: 'label' | 'separator'
}

const props = defineProps<{
  leagueOptions: Array<{ label: string, value: string }>
  typeOptions: TypeOption[][]
  targetOptions: SelectOption[][]
  rangeOptions: Array<{ label: string, value: RangeMode, disabled?: boolean, external?: boolean }>
  leaguesLoading: boolean
  exchangeLoading: boolean
  exchangeFetching: boolean
  feedError?: boolean
  lastUpdated: string | null
  snapshotCount: number
  calculatedCount?: number
  availableFrom?: number
  snapshotIntervalMinutes?: number
  provider: string
  external?: boolean
  historyPending?: boolean
  demoAvailable?: boolean
  demoPreparing?: boolean
}>()

const { t } = useI18n()
const { serverInfoVisible } = useAuthSession()
const recording = useRecording()
const demoBuild = useDemoBuild()
const demoFixture = useDemoFixtureInfo()
const league = defineModel<string>('league', { required: true })
const type = defineModel<DashboardScope>('type', { required: true })
const targetId = defineModel<string>('targetId', { required: true })
const targetAmount = defineModel<number>('targetAmount', { default: 1 })
const range = defineModel<RangeMode>('range', { required: true })
const invertRate = defineModel<boolean>('invertRate', { required: true })
const demoMode = defineModel<boolean>('demoMode', { default: false })

const selectedTarget = computed(() => props.targetOptions.flat().find(o => o.value && o.value === targetId.value))

const darkScope = 'dark'
const PRIMARY_TYPES = new Set<string>([ALL_CATEGORIES, 'Currency', TRACKED_ITEMS_TYPE])

const typeItems = computed(() => props.typeOptions.flat().filter((o): o is TypeOption & { value: DashboardScope } => Boolean(o.value)))
const primaryTypes = computed(() => typeItems.value.filter(o => PRIMARY_TYPES.has(o.value)))
const otherTypes = computed(() => typeItems.value.filter(o => !PRIMARY_TYPES.has(o.value)))
const tracked = computed(() => type.value === TRACKED_ITEMS_TYPE)
const otherActive = computed(() => !PRIMARY_TYPES.has(type.value))
/** With all categories the currency category stands for the recording state. */
const sourceType = computed<ExchangeType>(() => type.value === ALL_CATEGORIES ? 'Currency' : type.value)
const otherType = computed<DashboardScope | undefined>({
  get: () => otherActive.value ? type.value : undefined,
  set: (value) => {
    if (value) type.value = value
  }
})

function isRecorded(value: DashboardScope): boolean {
  return value !== ALL_CATEGORIES && recording.isRecordedType(value)
}

const fieldLabel = 'mb-1.5 block font-condensed text-[11px] font-semibold tracking-[0.14em] text-primary uppercase'
</script>

<template>
  <section
    :class="darkScope"
    class="border-b border-(--cabinet-rule) bg-(--cabinet-lining) text-default"
    :aria-label="t('filters.bandLabel')"
  >
    <UContainer class="py-4">
      <div class="grid gap-x-6 gap-y-4 md:grid-cols-2 xl:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_minmax(0,16rem)_auto] xl:items-start">
        <div>
          <label :class="fieldLabel">{{ t('filters.league') }}</label>
          <USelectMenu
            v-model="league"
            :items="leagueOptions"
            value-key="value"
            label-key="label"
            :loading="leaguesLoading"
            :placeholder="t('filters.selectLeague')"
            searchable
            class="w-full"
          >
            <template #item-trailing="{ item }">
              <UIcon
                v-if="!demoBuild && recording.isRecordedLeague(item.value)"
                name="i-lucide-database"
                class="size-3.5 text-primary"
                :aria-label="t('recording.recordedLeague')"
              />
            </template>
          </USelectMenu>
        </div>

        <div class="min-w-0">
          <span :class="fieldLabel">{{ t('filters.category') }}</span>
          <div class="flex flex-wrap items-stretch gap-1.5">
            <div
              class="inline-flex"
              role="radiogroup"
              :aria-label="t('filters.category')"
            >
              <button
                v-for="(option, index) in primaryTypes"
                :key="option.value"
                type="button"
                role="radio"
                :aria-checked="type === option.value"
                class="h-8 border px-3.5 font-condensed text-sm font-medium tracking-wide transition-colors"
                :class="[
                  index > 0 ? '-ml-px' : '',
                  type === option.value
                    ? 'relative z-10 border-primary bg-primary text-inverted'
                    : 'border-accented bg-default text-toned hover:text-highlighted hover:bg-elevated'
                ]"
                @click="type = option.value"
              >
                {{ option.label }}
                <UIcon
                  v-if="!demoBuild && isRecorded(option.value)"
                  name="i-lucide-database"
                  class="ml-1 size-3 align-[-1px]"
                  :aria-label="t('recording.recordedCategory')"
                />
              </button>
            </div>
            <USelectMenu
              v-model="otherType"
              :items="otherTypes"
              value-key="value"
              label-key="label"
              :placeholder="t('filters.moreCategories')"
              searchable
              class="min-w-44 flex-1 sm:max-w-64"
              :ui="{ base: otherActive ? 'ring-primary text-highlighted' : '' }"
            >
              <template #item-trailing="{ item }">
                <UIcon
                  v-if="!demoBuild && isRecorded(item.value)"
                  name="i-lucide-database"
                  class="size-3.5 text-primary"
                  :aria-label="t('recording.recordedCategory')"
                />
              </template>
            </USelectMenu>
          </div>
        </div>

        <div>
          <label :class="fieldLabel">{{ t('filters.valueShownIn') }}</label>
          <UFieldGroup class="flex w-full">
            <USelectMenu
              v-model="targetId"
              :items="targetOptions"
              value-key="value"
              label-key="label"
              :loading="exchangeLoading"
              :placeholder="t('filters.selectTarget')"
              searchable
              class="min-w-0 flex-1"
            />
            <DashboardTargetAmountInput
              v-if="invertRate"
              v-model="targetAmount"
              class="w-20 shrink-0"
            />
          </UFieldGroup>
          <DashboardRateDirectionSwitch
            v-model="invertRate"
            class="mt-2"
            :amount="targetAmount"
            :target-name="selectedTarget?.label ?? t('common.target')"
            :target-image="selectedTarget?.avatar?.src"
          />
        </div>

        <div>
          <span :class="fieldLabel">{{ t('filters.timeRange') }}</span>
          <DashboardRangeSelect
            v-model="range"
            :options="rangeOptions"
            :label="t('filters.timeRange')"
          />
          <DashboardDataSourceHint
            :range="range"
            :provider="provider"
            :snapshot-count="snapshotCount"
            :calculated-count="calculatedCount"
            :available-from="availableFrom"
            :interval-minutes="snapshotIntervalMinutes"
            :demo="demoMode"
            :tracked="tracked"
            :external="external"
            :pending="historyPending"
            :league="league"
            :type="sourceType"
          />
        </div>
      </div>

      <div class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-default pt-3 text-xs text-muted">
        <span class="inline-flex items-center gap-1.5">
          <span
            class="size-1.5 rounded-full"
            :class="feedError ? 'bg-error' : demoBuild ? 'bg-warning' : 'bg-success'"
          />
          <template v-if="demoBuild && !feedError">{{ t('demoBuild.feedLabel', { date: demoFixture.date.value, provider }) }}</template>
          <template v-else>{{ feedError ? t('market.feedUnavailable') : t('market.liveViaCache') }} · {{ tracked ? t('filters.trackedLabel') : isGggPriceSource(provider) ? t('filters.gggLabel') : t('filters.apiLabel', { provider }) }}</template>
        </span>
        <span class="inline-flex items-center gap-1.5">
          <UIcon
            :name="exchangeFetching ? 'i-lucide-loader-circle' : 'i-lucide-clock'"
            class="size-3.5"
            :class="exchangeFetching ? 'animate-spin text-primary' : 'text-dimmed'"
          />
          {{ exchangeFetching ? t('filters.refreshing') : t('filters.lastFetch', { time: lastUpdated ?? '—' }) }}
        </span>
        <span class="inline-flex items-center gap-1.5">
          <UIcon
            name="i-lucide-archive"
            class="size-3.5 text-dimmed"
          />
          {{ t('filters.snapshotsStored', { count: snapshotCount }) }}
        </span>
        <NuxtLink
          v-if="serverInfoVisible"
          to="/server-info"
          class="inline-flex items-center gap-1.5 underline decoration-(--ui-border-accented) underline-offset-4 transition-colors hover:text-highlighted hover:decoration-primary"
        >
          {{ t('filters.serverInfo') }}
        </NuxtLink>
        <div class="inline-flex flex-wrap items-center gap-x-5 gap-y-2 sm:ml-auto">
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
                v-if="demoPreparing"
                name="i-lucide-loader-circle"
                class="size-3.5 animate-spin text-primary"
              />
              {{ demoPreparing ? t('filters.preparingDemo') : t('filters.demoHistory') }}
            </span>
          </label>
          <slot name="actions" />
        </div>
      </div>
    </UContainer>
  </section>
</template>
