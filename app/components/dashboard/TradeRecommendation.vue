<script setup lang="ts">
import type { RangeMode } from '~/composables/useDashboardSettings'
import type { RecommendationCurrency, TradeRecommendation } from '~/utils/tradeRecommendation'
import { formatChange, formatRateDisplay, formatTargetAmount } from '~/utils/rates'
import type { LayoutPage } from '~/utils/layoutSections'

const props = defineProps<{
  recommendation: TradeRecommendation
  layoutPage?: LayoutPage
  range: RangeMode
  invertRate: boolean
  linkFor: (id: string) => { path: string, query: Record<string, string> }
}>()

const { t } = useI18n()

const rangeLabel = computed(() => t(`recommendation.ranges.${props.range}`))
const changeClass = computed(() => {
  if (!Number.isFinite(props.recommendation.change) || props.recommendation.change === 0) return 'text-muted'
  return props.recommendation.change > 0 ? 'text-success' : 'text-error'
})
function amountOf(currency: RecommendationCurrency): number {
  return currency.amount ?? 1
}

const summary = computed(() => props.recommendation.change >= 0
  ? t('recommendation.summaryPositive', {
      coin: props.recommendation.coinName,
      target: props.recommendation.targetName,
      range: rangeLabel.value
    })
  : t('recommendation.summaryNegative', { range: rangeLabel.value }))
</script>

<template>
  <section class="border border-t-2 border-default border-t-primary bg-elevated">
    <div class="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
      <div class="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <UIcon
          name="i-lucide-telescope"
          class="size-5 shrink-0 text-primary"
        />
        <h2 class="font-condensed text-base font-semibold tracking-[0.08em] whitespace-nowrap text-highlighted uppercase">
          {{ t('recommendation.title') }}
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
            :aria-label="t('recommendation.details')"
          />
          <template #content>
            <div class="max-w-sm space-y-2 p-3 text-xs leading-5">
              <p class="text-sm text-toned">
                {{ summary }}
              </p>
              <p class="text-muted">
                {{ invertRate ? t('recommendation.subtitleOn') : t('recommendation.subtitleOff') }}
              </p>
              <p class="text-dimmed">
                {{ t('recommendation.disclaimer') }}
              </p>
            </div>
          </template>
        </UPopover>
      </div>

      <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span class="text-sm text-dimmed">{{ formatTargetAmount(amountOf(recommendation.from)) }}</span>
        <UTooltip :text="recommendation.from.name">
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <ItemIcon
              v-if="recommendation.from.image"
              :src="recommendation.from.image"
              :alt="recommendation.from.name"
              class="size-6 shrink-0 object-contain"
              loading="lazy"
            />
            <UIcon
              v-else
              name="i-lucide-coins"
              class="size-5 shrink-0 text-dimmed"
            />
            <span class="max-w-40 truncate text-sm font-medium text-highlighted">{{ recommendation.from.name }}</span>
          </span>
        </UTooltip>
        <UIcon
          name="i-lucide-arrow-right"
          class="size-4 shrink-0 text-primary"
        />
        <ConvertedMark
          :conversion="recommendation.conversion"
          :item-name="recommendation.coinName"
          :target-name="recommendation.targetName"
          :invert="invertRate"
          :amount="recommendation.from.amount"
        />
        <span class="text-lg font-semibold text-highlighted">{{ formatRateDisplay(recommendation.rate) }}</span>
        <UTooltip :text="recommendation.to.name">
          <span class="inline-flex min-w-0 items-center gap-1.5">
            <ItemIcon
              v-if="recommendation.to.image"
              :src="recommendation.to.image"
              :alt="recommendation.to.name"
              class="size-6 shrink-0 object-contain"
              loading="lazy"
            />
            <UIcon
              v-else
              name="i-lucide-coins"
              class="size-5 shrink-0 text-dimmed"
            />
            <span class="max-w-40 truncate text-sm font-medium text-highlighted">{{ recommendation.to.name }}</span>
          </span>
        </UTooltip>
      </div>

      <div class="flex items-center gap-3">
        <DashboardSparkline
          :values="recommendation.sparkline"
          :positive="recommendation.change >= 0"
          :width="96"
          :height="28"
        />
        <span
          class="text-lg font-semibold"
          :class="changeClass"
          :title="t('recommendation.changeLabel', { range: rangeLabel })"
        >
          {{ formatChange(recommendation.change) }}
        </span>
      </div>

      <div class="flex items-center gap-2 sm:ml-auto">
        <UButton
          :to="linkFor(recommendation.coinId)"
          color="primary"
          variant="outline"
          trailing-icon="i-lucide-arrow-up-right"
          :aria-label="t('recommendation.openCoin', { coin: recommendation.coinName })"
        >
          {{ recommendation.coinName }}
        </UButton>
        <LayoutHideButton
          v-if="layoutPage"
          :page="layoutPage"
          section="recommendation"
        />
      </div>
    </div>
  </section>
</template>
