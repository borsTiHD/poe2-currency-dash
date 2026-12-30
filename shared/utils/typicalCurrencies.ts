import type { ExchangeCore } from '../types/poe'

export const TYPICAL_CURRENCY_IDS = ['divine', 'exalted', 'chaos'] as const
export type TypicalCurrencyId = (typeof TYPICAL_CURRENCY_IDS)[number]
export const TYPICAL_CURRENCY_ID_SET = new Set<string>(TYPICAL_CURRENCY_IDS)

/** `image` names the icon like the provider does, shown via `ItemIcon` (see `itemIcons.ts`). */
export const TYPICAL_CURRENCY_META: Record<TypicalCurrencyId, { name: string, image: string }> = {
  divine: {
    name: 'Divine Orb',
    image: 'https://assets.poe.ninja/poe2/items/stackablecurrency/currencymodvalues.webp'
  },
  exalted: {
    name: 'Exalted Orb',
    image: 'https://assets.poe.ninja/poe2/items/stackablecurrency/currencyaddmodtorare.webp'
  },
  chaos: {
    name: 'Chaos Orb',
    image: 'https://assets.poe.ninja/poe2/items/stackablecurrency/currencyrerollrare.webp'
  }
}

export function resolveTypicalCurrencyPrimaryValues(
  core: Pick<ExchangeCore, 'primary' | 'rates'>
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const id of TYPICAL_CURRENCY_IDS) {
    if (id === core.primary) {
      out[id] = 1
      continue
    }
    const rate = core.rates?.[id]
    if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
      out[id] = 1 / rate
    }
  }
  return out
}
