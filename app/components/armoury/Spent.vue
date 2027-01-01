<script setup lang="ts">
import { useCostRates } from '~/composables/useCostRates'
import { useGearTexts } from '~/composables/useGearTexts'
import { costCurrency, sumCosts } from '~/utils/gearCosts'
import type { GearEntry } from '~/utils/gearStore'

/** What the items of a set have cost together. */
const props = defineProps<{
  /** Everything the character has; wishes are not bought yet. */
  entries: GearEntry[]
  league: string
  /** Currency of the sum when the costs differ. */
  targetId: string
}>()

const { t } = useI18n()
const { roundedCostText } = useGearTexts()
const costs = computed(() => props.entries.flatMap(({ cost }) => cost ?? []))
const { rates, loading, failed } = useCostRates(() => props.league, () => costs.value)
const spent = computed(() => sumCosts(costs.value, rates.value, props.targetId))
const parts = computed(() => spent.value.parts.map(part => roundedCostText(part)).join(' + '))
</script>

<template>
  <section
    v-if="costs.length"
    class="space-y-1 border-t border-default pt-4 text-sm"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h3 class="font-medium text-highlighted">
        {{ t('armoury.spent.title') }}
      </h3>
      <p class="font-semibold text-highlighted tabular-nums">
        {{ spent.total ? `${spent.converted ? '≈ ' : ''}${roundedCostText(spent.total)}` : parts }}
      </p>
    </div>
    <p
      v-if="spent.converted"
      class="text-xs text-muted tabular-nums"
    >
      {{ parts }}
    </p>
    <p class="text-xs leading-5 text-muted">
      {{ t('armoury.spent.help', { count: costs.length, total: entries.length }) }}
      {{ loading ? t('armoury.costs.loading')
        : failed ? t('armoury.costs.failed', { league })
          : spent.unknown.length ? t('armoury.costs.unknown', { currencies: spent.unknown.map(id => costCurrency(id).name).join(', ') })
            : spent.converted ? t('armoury.costs.today', { league }) : '' }}
    </p>
  </section>
</template>
