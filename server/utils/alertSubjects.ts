import type { AlertRule } from '~~/shared/types/poe'
import { TYPICAL_CURRENCY_ID_SET, TYPICAL_CURRENCY_META, type TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import { resolveAlertLinkBaseUrl } from '~~/server/utils/alertConfig'
import { readItemCatalog } from '~~/server/utils/itemCatalog'
import { publicIconUrl } from '~~/server/utils/itemArt'
import { serverLog } from '~~/server/utils/serverLog'

export interface AlertSubject {
  id: string
  name: string
  /** Icon URL (http(s) only) that other services can load. */
  image?: string
}

export interface AlertSubjects {
  item: AlertSubject
  target: AlertSubject
  /** Detail page of the item in the dashboard, only with `POE2_ALERTS_LINK_BASE_URL`. */
  url?: string
}

function httpImage(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? publicIconUrl(url.toString()) : undefined
  } catch {
    return undefined
  }
}

function typicalSubject(id: string): AlertSubject | null {
  if (!TYPICAL_CURRENCY_ID_SET.has(id)) return null
  const meta = TYPICAL_CURRENCY_META[id as TypicalCurrencyId]
  return { id, name: meta.name, image: publicIconUrl(meta.image) }
}

export function alertDetailUrl(base: string, rule: Pick<AlertRule, 'type' | 'itemId' | 'targetId'>, league: string): string {
  const query = new URLSearchParams({ league, type: rule.type, target: rule.targetId })
  return `${base}/currency/${encodeURIComponent(rule.itemId)}?${query.toString()}`
}

/** Name and icon of an item from the catalog of its category; the id when the catalog has no entry. */
export function alertSubject(catalog: ReadonlyMap<string, { name: string, image?: string }>, id: string, preferTypical: boolean): AlertSubject {
  const typical = typicalSubject(id)
  if (typical && preferTypical) return typical
  const entry = catalog.get(id)
  if (entry) {
    const image = httpImage(entry.image)
    return { id, name: entry.name, ...(image ? { image } : {}) }
  }
  return typical ?? { id, name: id }
}

/** Names and icons of the rule's item and target from the league's item catalog; ids when the catalog has no entry. */
export async function resolveAlertSubjects(rule: AlertRule, league: string): Promise<AlertSubjects> {
  let catalog = new Map<string, { name: string, image?: string }>()
  try {
    catalog = await readItemCatalog(league, rule.type)
  } catch (err) {
    serverLog.warn(`[alerts] item catalog lookup for rule "${rule.id}" failed`, err)
  }
  const base = resolveAlertLinkBaseUrl()
  return {
    item: alertSubject(catalog, rule.itemId, false),
    target: alertSubject(catalog, rule.targetId, true),
    ...(base ? { url: alertDetailUrl(base, rule, league) } : {})
  }
}
