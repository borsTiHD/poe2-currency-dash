import { describe, expect, it } from 'vitest'
import type { ExchangeApiResponse, ExchangeLine, ExchangeType } from '~~/shared/types/poe'
import {
  MAX_BROWSER_ALERT_SOURCES,
  MAX_BROWSER_ALERTS,
  addBrowserAlert,
  browserAlertSourceKey,
  browserAlertSources,
  evaluateBrowserAlerts,
  parseBrowserAlerts,
  rateForBrowserAlert,
  serializeBrowserAlerts,
  type BrowserAlertInput,
  type BrowserAlertRule
} from '~/utils/browserAlerts'

function exchange(type: ExchangeType, lines: ExchangeLine[], league = 'L'): ExchangeApiResponse {
  return {
    league,
    type,
    fetchedAt: 0,
    source: 'cache',
    provider: 'poe.ninja',
    sparklineWindowHours: 168,
    core: { primary: 'divine', rates: { exalted: 250, chaos: 50 }, items: [] },
    items: [],
    lines
  } as unknown as ExchangeApiResponse
}

function line(id: string, primaryValue: number): ExchangeLine {
  return { id, primaryValue, name: id, sparkline: { totalChange: 0, data: [0, 0] } } as unknown as ExchangeLine
}

const input: BrowserAlertInput = {
  league: 'L',
  type: 'Runes',
  itemId: 'rune',
  targetId: 'exalted',
  condition: 'above',
  value: 6,
  name: 'Rune'
}

function rule(overrides: Partial<BrowserAlertRule> = {}): BrowserAlertRule {
  return { ...input, id: 'r1', createdAt: 1, active: false, ...overrides }
}

describe('browser alert storage', () => {
  it('round-trips valid rules and drops invalid ones', () => {
    const rules = [rule(), rule({ id: 'r2', condition: 'below', value: 2, lastTriggeredAt: 5, active: true })]
    const raw = JSON.parse(serializeBrowserAlerts(rules)) as { rules: unknown[] }
    raw.rules.push({ ...rule({ id: 'bad' }), value: -1 }, { ...rule({ id: 'bad2' }), type: 'Nope' }, rule())
    expect(parseBrowserAlerts(JSON.stringify(raw))).toEqual(rules)
    expect(parseBrowserAlerts('nope')).toEqual([])
    expect(parseBrowserAlerts(null)).toEqual([])
  })

  it('caps rules and league/category sources', () => {
    const many = Array.from({ length: MAX_BROWSER_ALERTS + 5 }, (_, i) => rule({ id: `r${i}` }))
    expect(parseBrowserAlerts(serializeBrowserAlerts(many))).toHaveLength(MAX_BROWSER_ALERTS)

    const leagues = Array.from({ length: MAX_BROWSER_ALERT_SOURCES + 2 }, (_, i) => rule({ id: `r${i}`, league: `L${i}` }))
    const parsed = parseBrowserAlerts(serializeBrowserAlerts(leagues))
    expect(browserAlertSources(parsed)).toHaveLength(MAX_BROWSER_ALERT_SOURCES)
  })
})

describe('addBrowserAlert', () => {
  it('adds a rule and arms it by the current rate', () => {
    const below = addBrowserAlert([], input, { id: 'a', now: 10, currentRate: 5 })
    expect(below.result).toBe('added')
    expect(below.rules[0]).toMatchObject({ id: 'a', createdAt: 10, active: false })

    const holds = addBrowserAlert([], input, { id: 'b', now: 10, currentRate: 7 })
    expect(holds.rules[0]?.active).toBe(true)
  })

  it('rejects invalid input and enforces limits', () => {
    expect(addBrowserAlert([], { ...input, value: 0 }, { id: 'a', now: 1, currentRate: null }).result).toBe('invalid')

    const full = Array.from({ length: MAX_BROWSER_ALERTS }, (_, i) => rule({ id: `r${i}` }))
    expect(addBrowserAlert(full, input, { id: 'a', now: 1, currentRate: null }).result).toBe('limitAlerts')

    const sources = Array.from({ length: MAX_BROWSER_ALERT_SOURCES }, (_, i) => rule({ id: `r${i}`, league: `L${i}` }))
    expect(addBrowserAlert(sources, { ...input, league: 'Other' }, { id: 'a', now: 1, currentRate: null }).result).toBe('limitSources')
    expect(addBrowserAlert(sources, { ...input, league: 'L0' }, { id: 'a', now: 1, currentRate: null }).result).toBe('added')
  })
})

describe('rateForBrowserAlert', () => {
  it('converts into category items and typical targets', () => {
    const runes = exchange('Runes', [line('rune', 0.02), line('other', 0.01)])
    expect(rateForBrowserAlert(rule(), runes)).toBeCloseTo(5)
    expect(rateForBrowserAlert(rule({ targetId: 'other' }), runes)).toBeCloseTo(2)
    expect(rateForBrowserAlert(rule({ targetId: 'missing' }), runes)).toBeNull()
    expect(rateForBrowserAlert(rule(), exchange('Runes', [line('rune', 0.02)], 'Other'))).toBeNull()
    expect(rateForBrowserAlert(rule(), undefined)).toBeNull()
  })
})

describe('evaluateBrowserAlerts', () => {
  const key = browserAlertSourceKey({ league: 'L', type: 'Runes' })
  const at = (primaryValue: number) => new Map([[key, exchange('Runes', [line('rune', primaryValue)])]])

  it('fires once when the condition starts to hold and re-arms after it stops', () => {
    let rules = [rule()]
    let result = evaluateBrowserAlerts(rules, at(0.02), 100)
    expect(result).toMatchObject({ changed: false, triggered: [] })
    expect(result.rules).toBe(rules)

    result = evaluateBrowserAlerts(rules, at(0.028), 200)
    expect(result.changed).toBe(true)
    expect(result.triggered).toHaveLength(1)
    expect(result.triggered[0]?.rate).toBeCloseTo(7)
    rules = result.rules
    expect(rules[0]).toMatchObject({ active: true, lastTriggeredAt: 200 })

    result = evaluateBrowserAlerts(rules, at(0.03), 300)
    expect(result).toMatchObject({ changed: false, triggered: [] })

    result = evaluateBrowserAlerts(rules, at(0.02), 400)
    expect(result.changed).toBe(true)
    expect(result.triggered).toEqual([])
    rules = result.rules
    expect(rules[0]).toMatchObject({ active: false, lastTriggeredAt: 200 })

    result = evaluateBrowserAlerts(rules, at(0.0241), 500)
    expect(result.triggered).toHaveLength(1)
  })

  it('handles below rules and skips rules without data', () => {
    const rules = [rule({ condition: 'below', value: 3 }), rule({ id: 'r2', league: 'Elsewhere' })]
    const result = evaluateBrowserAlerts(rules, at(0.01), 1)
    expect(result.triggered.map(item => item.rule.id)).toEqual(['r1'])
    expect(result.rules[1]).toBe(rules[1])
  })
})
