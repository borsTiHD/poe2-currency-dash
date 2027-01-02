<script setup lang="ts">
import { useCostRates } from '~/composables/useCostRates'
import { useGearTexts } from '~/composables/useGearTexts'
import type { WornItem } from '~/composables/useGearView'
import { costCurrency, sumCosts, type CostSum } from '~/utils/gearCosts'

/** What the worn items of a set have cost together, and apart from that those on the bench. */
const props = defineProps<{
  /** Worn items of all weapon sets and jewels; wishes among them are not bought yet. */
  worn: WornItem[]
  benched: WornItem[]
  league: string
  /** Currency of the sum when the costs differ. */
  targetId: string
}>()

const { t } = useI18n()
const { roundedCostText } = useGearTexts()
const costsOf = (items: WornItem[]) => items.flatMap(({ entry }) => entry.cost ?? [])
const wornItems = computed(() => props.worn.filter(({ isWish }) => !isWish))
const wornCosts = computed(() => costsOf(wornItems.value))
const benchCosts = computed(() => costsOf(props.benched))
const { rates, loading, failed } = useCostRates(() => props.league, () => [...wornCosts.value, ...benchCosts.value])
const spent = computed(() => sumCosts(wornCosts.value, rates.value, props.targetId))
const onBench = computed(() => sumCosts(benchCosts.value, rates.value, props.targetId))
const partsText = ({ parts }: CostSum) => parts.map(part => roundedCostText(part)).join(' + ')
const sumText = (sum: CostSum) => sum.total ? `${sum.converted ? '≈ ' : ''}${roundedCostText(sum.total)}` : partsText(sum) || '–'
const unknown = computed(() => [...new Set([...spent.value.unknown, ...onBench.value.unknown])])
</script>

<template>
  <section
    v-if="wornCosts.length || benchCosts.length"
    class="space-y-1 border-t border-default pt-4 text-sm"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 class="font-medium text-highlighted">
        {{ t('armoury.spent.title') }}
      </h3>
      <p class="font-semibold text-highlighted tabular-nums">
        {{ sumText(spent) }}
      </p>
    </div>
    <p
      v-if="spent.converted"
      class="text-xs text-muted tabular-nums"
    >
      {{ partsText(spent) }}
    </p>
    <div
      v-if="benchCosts.length"
      class="flex flex-wrap items-baseline justify-between gap-x-4 text-muted"
    >
      <p>{{ t('armoury.spent.bench') }}</p>
      <p class="tabular-nums">
        {{ sumText(onBench) }}
      </p>
    </div>
    <p class="text-xs leading-5 text-muted">
      {{ t('armoury.spent.help', { count: wornCosts.length, total: wornItems.length }) }}
      {{ loading ? t('armoury.costs.loading')
        : failed ? t('armoury.costs.failed', { league })
          : unknown.length ? t('armoury.costs.unknown', { currencies: unknown.map(id => costCurrency(id).name).join(', ') })
            : spent.converted || onBench.converted ? t('armoury.costs.today', { league }) : '' }}
    </p>
  </section>
</template>
