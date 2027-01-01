import { QUICK_PICK_CURRENCY_IDS } from '~~/shared/types/constants'
import { TYPICAL_CURRENCY_META } from '~~/shared/utils/typicalCurrencies'

export interface CostCurrency {
  id: string
  name: string
  /** Names the icon like the provider does, shown via `ItemIcon`. */
  image?: string
}

const icon = (name: string) => `https://assets.poe.ninja/poe2/items/stackablecurrency/${name}.webp`

/** Names of the quick picks, which are also the currencies most items are sold for. */
const META: Record<string, { name: string, image: string }> = {
  ...TYPICAL_CURRENCY_META,
  vaal: { name: 'Vaal Orb', image: icon('currencyvaal') },
  regal: { name: 'Regal Orb', image: icon('currencyupgrademagictorare') },
  alch: { name: 'Orb of Alchemy', image: icon('currencyupgradetorare') },
  transmute: { name: 'Orb of Transmutation', image: icon('currencyupgradetomagic') },
  annul: { name: 'Orb of Annulment', image: icon('annullorb') },
  mirror: { name: 'Mirror of Kalandra', image: icon('currencyduplicate') },
  aug: { name: 'Orb of Augmentation', image: icon('currencyaddmodtomagic') },
  chance: { name: 'Orb of Chance', image: icon('currencyupgradetounique') }
}

/** Other short names of an item text stay as they are. */
export function costCurrency(id: string): CostCurrency {
  return { id, ...(Object.hasOwn(META, id) ? META[id]! : { name: id }) }
}

/** Currencies to choose from; `current` is offered even when it is not one of the usual ones. */
export function costCurrencies(current?: string): CostCurrency[] {
  const usual = ['divine', 'exalted', 'chaos']
  const ids = [...usual, ...QUICK_PICK_CURRENCY_IDS.filter(id => !usual.includes(id))]
  return [...ids, ...(current && !ids.includes(current) ? [current] : [])].map(costCurrency)
}
