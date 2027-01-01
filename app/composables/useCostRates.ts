import type { ExchangeType } from '~~/shared/types/poe'
import { useExchange } from '~/composables/usePoeApi'
import { costRates } from '~/utils/gearCosts'
import type { GearCost } from '~/utils/gearStore'

/** Rates of today to compare these costs; only loaded when they are in different currencies. */
export function useCostRates(league: () => string, costs: () => GearCost[]) {
  const needed = computed(() => new Set(costs().map(({ currency }) => currency)).size > 1)
  const query = useExchange(computed(league), ref<ExchangeType>('Currency'), needed)
  // The answer for another league stays until the new one is there.
  const rates = computed(() => costRates(query.data.value?.league === league() ? query.data.value : undefined))
  const isMissing = computed(() => needed.value && !rates.value.size)
  return {
    rates,
    loading: computed(() => isMissing.value && query.isFetching.value),
    failed: computed(() => isMissing.value && !query.isFetching.value)
  }
}
