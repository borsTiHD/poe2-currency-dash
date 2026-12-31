import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, effectScope, nextTick, ref, watch, type EffectScope } from 'vue'
import { useArbitragePage } from '~/composables/useArbitragePage'
import { ARBITRAGE_DEFAULTS } from '~/utils/arbitrage'

const reference = { exaltedPerDivine: 300, chaosPerDivine: 15, exaltedPerChaos: 20 }

vi.mock('~/composables/usePoeApi', () => ({
  useGggArbitrage: () => ({ currentData: ref({ status: 'ok', rows: [], reference, latestReference: reference }), error: ref(null) })
}))

let scope: EffectScope

function openPage() {
  return scope.run(() => useArbitragePage())!
}

beforeEach(() => {
  scope = effectScope()
  const globals = {
    ref,
    computed,
    watch,
    useI18n: () => ({ t: (key: string) => key, locale: ref('en') }),
    useDashboardSettings: () => ({ league: ref('L'), settingsLoaded: ref(true) }),
    useAppFeatures: () => ({ gggExchangeEnabled: ref(true), loaded: ref(true) }),
    useQuerySync: () => ({ queryApplied: ref(true) }),
    useLeagueSelection: () => ({ leaguesQuery: {}, leagueOptions: ref([]) })
  }
  for (const [name, value] of Object.entries(globals)) vi.stubGlobal(name, value)
})

afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

describe('base currency of the arbitrage page', () => {
  it('converts the amounts for another base currency', async () => {
    const { settings } = openPage()
    settings.value.via = 'chaos'
    settings.value.base = 'chaos'
    await nextTick()
    expect(settings.value).toMatchObject({ base: 'chaos', via: 'all', minVolume: 25, minPrice: 0.05, amount: 5 })
  })

  it('goes back to the unchanged defaults on a reset', async () => {
    const { settings } = openPage()
    settings.value.base = 'chaos'
    await nextTick()
    settings.value = { ...ARBITRAGE_DEFAULTS }
    await nextTick()
    expect(settings.value).toEqual(ARBITRAGE_DEFAULTS)
    settings.value.base = 'divine'
    await nextTick()
    expect(settings.value).toMatchObject({ minVolume: 1.7, amount: 1 })
  })
})
