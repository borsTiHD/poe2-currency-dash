import type { ExchangeCore } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_IDS, TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'
import { getExchangeProvider } from '~~/server/utils/providers'
import { readLatestSnapshot, recordSnapshotFromOverview } from '~~/server/utils/snapshotStore'
import { serverLog } from '~~/server/utils/serverLog'

export interface TradeCurrencyContext {
  primary: string
  currencyValues: Record<string, number>
  typicalPrimaryValues: Record<string, number>
  core: ExchangeCore
}

export function resolveTradePrimary(): string {
  return getExchangeProvider().name === 'poe2scout' ? 'exalted' : 'divine'
}

export async function readTradeCurrencyContext(
  league: string,
  options: { ensure?: boolean } = {}
): Promise<TradeCurrencyContext> {
  let latest = await readLatestSnapshot(league, 'Currency')
  if (!latest && options.ensure) {
    try {
      const provider = getExchangeProvider()
      const data = await provider.fetchExchange(league, 'Currency')
      await recordSnapshotFromOverview(league, 'Currency', data.lines, data.core.primary, data.core.rates, data.items)
      latest = await readLatestSnapshot(league, 'Currency')
    } catch (err) {
      serverLog.warn('[trade] could not load reference currency snapshot', err)
    }
  }

  const primary = resolveTradePrimary()
  const currencyValues: Record<string, number> = {}
  if (latest?.rates) {
    for (const [id, value] of Object.entries(latest.rates)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) currencyValues[id] = value
    }
  }
  currencyValues[primary] = 1

  const typicalPrimaryValues: Record<string, number> = {}
  for (const id of TYPICAL_CURRENCY_IDS) {
    const value = currencyValues[id]
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) typicalPrimaryValues[id] = value
  }
  typicalPrimaryValues[primary] = 1

  const rates: Record<string, number> = {}
  for (const [id, value] of Object.entries(typicalPrimaryValues)) {
    if (value > 0) rates[id] = 1 / value
  }
  const items = TYPICAL_CURRENCY_IDS
    .filter(id => typicalPrimaryValues[id] !== undefined)
    .map(id => ({
      id,
      name: TYPICAL_CURRENCY_META[id].name,
      image: TYPICAL_CURRENCY_META[id].image,
      category: 'Currency'
    }))

  return {
    primary,
    currencyValues,
    typicalPrimaryValues,
    core: {
      items,
      rates,
      primary
    }
  }
}
