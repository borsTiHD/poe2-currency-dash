import type { ExchangeCore, ExchangeItem, ExchangeLine, ExchangeProviderName, ExchangeType, PoeLeague } from '~~/shared/types/poe'
import fixtureIndex from './fixture/index.json'

export interface DemoFixtureIndex {
  league: PoeLeague
  sourceLeague: string
  provider: ExchangeProviderName
  generatedAt: string
  types: ExchangeType[]
}

export interface DemoFixtureCategory {
  type: ExchangeType
  core: ExchangeCore
  lines: ExchangeLine[]
  items: ExchangeItem[]
}

export const demoFixtureIndex = fixtureIndex as DemoFixtureIndex

const categoryModules = import.meta.glob<DemoFixtureCategory>(['./fixture/*.json', '!./fixture/index.json'], { import: 'default' })

export async function loadDemoFixtureCategory(type: string): Promise<DemoFixtureCategory | null> {
  const loader = categoryModules[`./fixture/${type}.json`]
  return loader ? await loader() : null
}
