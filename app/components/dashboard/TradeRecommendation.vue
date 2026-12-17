<script setup lang="ts">
import type { RangeMode } from '~/composables/useDashboardSettings'
import type { TradeRecommendation } from '~/utils/tradeRecommendation'
import { formatChange, formatRate } from '~/utils/rates'

const props = defineProps<{
  recommendation: TradeRecommendation
  range: RangeMode
  invertRate: boolean
  linkFor: (id: string) => { path: string, query: Record<string, string> }
}>()

const { t } = useI18n()

const rangeLabel = computed(() => t(`recommendation.ranges.${props.range}`))
const changeColor = computed<'success' | 'error' | 'neutral'>(() => {
  if (!Number.isFinite(props.recommendation.change) || props.recommendation.change === 0) return 'neutral'
  return props.recommendation.change > 0 ? 'success' : 'error'
})
const summary = computed(() => props.recommendation.change >= 0
  ? t('recommendation.summaryPositive', {
      coin: props.recommendation.coinName,
      target: props.recommendation.targetName,
      range: rangeLabel.value
    })
  : t('recommendation.summaryNegative', { range: rangeLabel.value }))
</script>

<template>
  <UCard
    :ui="{
      root: 'ring-1 ring-default/90 shadow-sm dark:shadow-black/25 bg-elevated',
      body: 'p-4 sm:p-5'
    }"
  >
    <div class="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
      <div class="flex min-w-0 items-start gap-3">
        <div class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20">
          <UIcon
            name="i-lucide-trending-up"
            class="size-4"
          />
        </div>
        <div class="min-w-0 space-y-1.5">
          <div class="flex flex-wrap items-center gap-2">
            <h2 class="text-sm font-semibold text-highlighted">
              {{ t('recommendation.title') }}
            </h2>
            <UBadge
              color="primary"
              variant="subtle"
              size="sm"
            >
              {{ t('recommendation.badge') }}
            </UBadge>
            <UBadge
              color="neutral"
              variant="outline"
              size="sm"
              class="tabular-nums text-dimmed"
            >
              {{ rangeLabel }}
            </UBadge>
          </div>
          <p class="text-sm text-muted">
            {{ summary }}
          </p>
          <p class="text-xs text-dimmed">
            {{ invertRate ? t('recommendation.subtitleOn') : t('recommendation.subtitleOff') }}
          </p>
          <p class="text-[11px] text-dimmed/80">
            {{ t('recommendation.disclaimer') }}
          </p>
        </div>
      </div>

      <div class="flex shrink-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center xl:justify-end">
        <div class="space-y-1 rounded-xl border border-default/80 bg-muted/20 px-3.5 py-2.5">
          <p class="text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
            {{ t('recommendation.direction') }}
          </p>
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-xs text-dimmed tabular-nums">1</span>
            <UTooltip :text="recommendation.from.name">
              <span class="inline-flex min-w-0 items-center gap-1.5">
                <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/50 ring-1 ring-default/70">
                  <img
                    v-if="recommendation.from.image"
                    :src="recommendation.from.image"
                    :alt="recommendation.from.name"
                    class="size-4 object-contain"
                    loading="lazy"
                  >
                  <UIcon
                    v-else
                    name="i-lucide-coins"
                    class="size-3.5 text-dimmed"
                  />
                </span>
                <span class="max-w-28 truncate text-xs font-medium text-highlighted">
                  {{ recommendation.from.name }}
                </span>
              </span>
            </UTooltip>
            <UIcon
              name="i-lucide-arrow-right"
              class="size-3.5 text-dimmed"
            />
            <span class="text-sm font-semibold tabular-nums text-highlighted">{{ formatRate(recommendation.rate) }}</span>
            <UTooltip :text="recommendation.to.name">
              <span class="inline-flex min-w-0 items-center gap-1.5">
                <span class="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/50 ring-1 ring-default/70">
                  <img
                    v-if="recommendation.to.image"
                    :src="recommendation.to.image"
                    :alt="recommendation.to.name"
                    class="size-4 object-contain"
                    loading="lazy"
                  >
                  <UIcon
                    v-else
                    name="i-lucide-coins"
                    class="size-3.5 text-dimmed"
                  />
                </span>
                <span class="max-w-28 truncate text-xs font-medium text-highlighted">
                  {{ recommendation.to.name }}
                </span>
              </span>
            </UTooltip>
          </div>
        </div>

        <div class="flex items-center gap-2.5 rounded-xl border border-default/80 bg-muted/20 px-3.5 py-2.5">
          <div class="space-y-0.5">
            <p class="text-[10px] font-medium uppercase tracking-[0.08em] text-muted">
              {{ t('recommendation.changeLabel', { range: rangeLabel }) }}
            </p>
            <UBadge
              :color="changeColor"
              variant="subtle"
              size="sm"
              class="tabular-nums font-medium"
            >
              {{ formatChange(recommendation.change) }}
            </UBadge>
          </div>
          <DashboardSparkline
            :values="recommendation.sparkline"
            :positive="recommendation.change >= 0"
          />
        </div>

        <UButton
          :to="linkFor(recommendation.coinId)"
          size="sm"
          color="neutral"
          variant="soft"
          trailing-icon="i-lucide-arrow-up-right"
          :aria-label="t('recommendation.openCoin', { coin: recommendation.coinName })"
          class="cursor-pointer self-start sm:self-center"
        >
          {{ recommendation.coinName }}
        </UButton>
      </div>
    </div>
  </UCard>
</template>
