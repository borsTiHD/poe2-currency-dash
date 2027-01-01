import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AlertRule } from '~~/shared/types/poe'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('alerts')
const configPath = join(db.dir, 'alerts.json')
const runtime = {
  contact: 'operator@example.com',
  snapshot: { intervalMinutes: 60, retentionDays: 125 },
  alerts: { enabled: true as unknown, config: configPath, maxRules: 100, notifyTimeoutMs: 2000 }
}
installNitroGlobals(runtime)

const { parseAlertsConfig, loadAlertsConfig, ensureAlertsConfigFile, resetAlertsConfigCache } = await import('~~/server/utils/alertConfig')
const { evaluateAlertsForSnapshot } = await import('~~/server/utils/alertEvaluator')
const { buildAlertMessage, flushAlertDeliveries, sendAlertToChannel } = await import('~~/server/utils/alertNotifier')
const { readAlertStates, readAlertsInfo } = await import('~~/server/utils/alertState')
const { appendSnapshot, onSnapshotStored } = await import('~~/server/utils/snapshotStore')

const HOUR_MS = 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
const BASE_T = Date.UTC(2026, 11, 18, 0, 0, 0)
const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))

function writeConfig(rules: Array<Partial<AlertRule> & Record<string, unknown>>, channels: Record<string, unknown> = {
  discord: { type: 'discord', url: 'https://discord.example/api/webhooks/1/secret-token' },
  hook: { type: 'generic', url: 'https://hooks.example/poe2', token: 'tk' }
}) {
  writeFileSync(configPath, JSON.stringify({ channels, rules }))
  resetAlertsConfigCache()
}

function snapshot(t: number, rates: Record<string, number>, league = 'L', type: 'Currency' | 'Runes' = 'Currency') {
  return { league, type, t, rates }
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  fetchMock.mockImplementation(async () => new Response(null, { status: 204 }))
  runtime.alerts.enabled = true
})

afterEach(() => {
  vi.unstubAllGlobals()
})

afterAll(() => {
  db.cleanup()
})

describe('alert config', () => {
  it('creates the config from the bundled template with everything disabled', async () => {
    rmSync(configPath, { force: true })
    const ensured = await ensureAlertsConfigFile()
    expect(ensured).toEqual({ path: configPath, created: true })
    expect(JSON.parse(readFileSync(configPath, 'utf8')).rules.length).toBeGreaterThan(0)
    resetAlertsConfigCache()
    const config = await loadAlertsConfig()
    expect(config.rules).toEqual([])
    expect(config.channels.size).toBe(0)
  })

  it('validates channels and rules and applies defaults', () => {
    const config = parseAlertsConfig({
      channels: {
        ok: { type: 'ntfy', url: 'https://ntfy.example/topic', token: 'x' },
        badType: { type: 'email', url: 'https://x.example' },
        badUrl: { type: 'discord', url: 'ftp://x' },
        off: { type: 'discord', url: 'https://x.example', enabled: false }
      },
      rules: [
        { id: 'a', itemId: 'divine', condition: 'above', value: 300, channels: ['ok', 'off'] },
        { id: 'b', itemId: 'divine', condition: 'changePercent', value: -10, channels: ['ok'] },
        { id: 'a', itemId: 'chaos', condition: 'below', value: 1, channels: ['ok'] },
        { id: 'c', itemId: 'divine', condition: 'above', value: -1, channels: ['ok'] },
        { id: 'd', itemId: 'divine', condition: 'above', value: 1, channels: ['badType'] },
        { id: 'e', type: 'Bogus', itemId: 'divine', condition: 'above', value: 1, channels: ['ok'] },
        { id: 'f', itemId: 'exalted', condition: 'above', value: 1, channels: ['ok'] },
        { id: 'g', itemId: 'divine', condition: 'above', value: 1, channels: ['ok'], enabled: false }
      ]
    }, configPath)
    expect(Array.from(config.channels.keys())).toEqual(['ok'])
    expect(config.rules).toEqual([
      { id: 'a', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 300, cooldownMinutes: 60, channels: ['ok'] },
      { id: 'b', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'changePercent', value: -10, windowHours: 24, cooldownMinutes: 60, channels: ['ok'] }
    ])
  })

  it('validates GGG exchange conditions', () => {
    const config = parseAlertsConfig({
      channels: { ok: { type: 'generic', url: 'https://x.example' } },
      rules: [
        { id: 'vol', itemId: 'divine', condition: 'gggVolumeChange', value: 200, windowHours: 6, channels: ['ok'] },
        { id: 'stock', type: 'Runes', itemId: 'rune', condition: 'gggStockBelow', value: 500, channels: ['ok'] },
        { id: 'swing', itemId: 'divine', condition: 'gggSwingAbove', value: 15, channels: ['ok'] },
        { id: 'vol-bad', itemId: 'divine', condition: 'gggVolumeChange', value: -100, channels: ['ok'] },
        { id: 'stock-bad', itemId: 'divine', condition: 'gggStockBelow', value: 0, channels: ['ok'] },
        { id: 'unique', type: 'UniqueWeapons', itemId: 'x', condition: 'gggStockBelow', value: 5, channels: ['ok'] },
        { id: 'tracked', type: 'TrackedItems', itemId: 'x', condition: 'gggSwingAbove', value: 5, channels: ['ok'] }
      ]
    }, configPath)
    expect(config.rules).toEqual([
      { id: 'vol', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'gggVolumeChange', value: 200, cooldownMinutes: 60, channels: ['ok'] },
      { id: 'stock', type: 'Runes', itemId: 'rune', targetId: 'exalted', condition: 'gggStockBelow', value: 500, cooldownMinutes: 60, channels: ['ok'] },
      { id: 'swing', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'gggSwingAbove', value: 15, cooldownMinutes: 60, channels: ['ok'] }
    ])
  })

  it('ignores GGG rules when a snapshot is stored', async () => {
    writeConfig([{ id: 'ggg-only', league: 'GO', itemId: 'divine', condition: 'gggSwingAbove', value: 1, channels: ['discord'] }])
    expect(await evaluateAlertsForSnapshot(snapshot(BASE_T, { divine: 300, exalted: 1 }, 'GO'))).toEqual([])
    expect(await readAlertStates({ league: 'GO' })).toEqual([])
  })

  it('caps the number of rules', () => {
    runtime.alerts.maxRules = 1
    const config = parseAlertsConfig({
      channels: { ok: { type: 'generic', url: 'https://x.example' } },
      rules: [
        { id: 'a', itemId: 'divine', condition: 'above', value: 1, channels: ['ok'] },
        { id: 'b', itemId: 'divine', condition: 'above', value: 2, channels: ['ok'] }
      ]
    }, configPath)
    runtime.alerts.maxRules = 100
    expect(config.rules.map(rule => rule.id)).toEqual(['a'])
  })
})

describe('alert evaluation', () => {
  it('fires once when a threshold is crossed and re-arms after the condition stopped holding', async () => {
    writeConfig([{ id: 'div-above', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 300, cooldownMinutes: 0, channels: ['discord'] }])
    const at = (h: number, divine: number) => evaluateAlertsForSnapshot(snapshot(BASE_T + h * HOUR_MS, { divine, exalted: 1 }))

    expect(await at(0, 290)).toHaveLength(0)
    expect(await at(1, 310)).toHaveLength(1)
    expect(await at(2, 320)).toHaveLength(0)
    expect(await at(3, 280)).toHaveLength(0)
    expect(await at(4, 305)).toHaveLength(1)
    await flushAlertDeliveries()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://discord.example/api/webhooks/1/secret-token')
    const embed = JSON.parse(String(init.body)).embeds[0]
    expect(embed).toMatchObject({ title: 'Divine Orb', description: '**Rose above 300 Exalted Orb**', color: 0x57F287 })
    expect(embed.fields[0]).toEqual({ name: 'Rate', value: '1 Divine Orb = 310 Exalted Orb', inline: true })
    expect(embed.url).toBeUndefined()
    const [state] = await readAlertStates({ ruleIds: ['div-above'] })
    expect(state).toMatchObject({ league: 'L', active: true, lastValue: 305, lastTriggeredAt: BASE_T + 4 * HOUR_MS, lastError: null })
    expect(state!.lastDeliveredAt).toBeTypeOf('number')
  })

  it('respects the cooldown and fires after it when the condition still holds', async () => {
    writeConfig([{ id: 'div-below', league: 'C', itemId: 'divine', targetId: 'exalted', condition: 'below', value: 100, cooldownMinutes: 90, channels: ['discord'] }])
    const at = (m: number, divine: number, league = 'C') => evaluateAlertsForSnapshot(snapshot(BASE_T + m * MINUTE_MS, { divine, exalted: 1 }, league))

    expect(await at(0, 90)).toHaveLength(1)
    expect(await at(30, 120)).toHaveLength(0)
    expect(await at(60, 95)).toHaveLength(0)
    expect(await at(95, 95)).toHaveLength(1)
    expect(await at(100, 50, 'Other')).toHaveLength(0)
  })

  it('evaluates percent changes against the oldest snapshot inside the window', async () => {
    writeConfig([{ id: 'rune-drop', type: 'Runes', itemId: 'rune', targetId: 'divine', condition: 'changePercent', value: -10, windowHours: 4, channels: ['hook'] }])
    const store = (h: number, rune: number) => appendSnapshot({ t: BASE_T + h * HOUR_MS, league: 'P', type: 'Runes', rates: { rune, divine: 1 } })
    await store(0, 10)
    expect(await evaluateAlertsForSnapshot(snapshot(BASE_T + 2 * HOUR_MS, { rune: 5, divine: 1 }, 'P', 'Runes'))).toHaveLength(0)
    await store(4, 9.5)
    const triggers = await evaluateAlertsForSnapshot(snapshot(BASE_T + 4 * HOUR_MS, { rune: 8.5, divine: 1 }, 'P', 'Runes'))
    expect(triggers).toHaveLength(1)
    expect(triggers[0]!.value).toBeCloseTo(-15)
    expect(triggers[0]!.baseline).toBe(10)
    await flushAlertDeliveries()
    const [, init] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tk')
    expect((init.headers as Record<string, string>)['User-Agent']).toMatch(/^poe2-currency-dash\//)
    expect(JSON.stringify(init)).not.toContain('operator@example.com')
    expect(JSON.parse(String(init.body))).toMatchObject({ event: 'poe2-currency-dash.alert', ruleId: 'rune-drop', league: 'P', type: 'Runes', baseline: 10 })
  })

  it('skips window snapshots without the item when picking the baseline', async () => {
    writeConfig([{ id: 'rune-gap', type: 'Runes', itemId: 'rune', targetId: 'divine', condition: 'changePercent', value: -10, windowHours: 4, channels: ['hook'] }])
    const store = (h: number, rates: Record<string, number>) => appendSnapshot({ t: BASE_T + h * HOUR_MS, league: 'G', type: 'Runes', rates })
    await store(0, { divine: 1 })
    await store(0.5, { rune: 20, divine: 1 })
    await store(2, { rune: 10, divine: 1 })
    const triggers = await evaluateAlertsForSnapshot(snapshot(BASE_T + 4 * HOUR_MS, { rune: 15, divine: 1 }, 'G', 'Runes'))
    expect(triggers).toHaveLength(1)
    expect(triggers[0]!.baseline).toBe(20)
    expect(triggers[0]!.value).toBeCloseTo(-25)
  })

  it('runs through the snapshot listener and does nothing when disabled', async () => {
    writeConfig([{ id: 'listener', league: 'Hook', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 1, channels: ['discord'] }])
    const unsubscribe = onSnapshotStored(evaluateAlertsForSnapshot)
    await appendSnapshot({ t: BASE_T, league: 'Hook', type: 'Currency', rates: { divine: 300, exalted: 1 } })
    unsubscribe()
    expect(await readAlertStates({ league: 'Hook' })).toHaveLength(1)

    runtime.alerts.enabled = false
    expect(await evaluateAlertsForSnapshot(snapshot(BASE_T, { divine: 300, exalted: 1 }, 'Hook2'))).toEqual([])
    expect(await readAlertsInfo()).toMatchObject({ enabled: false, rules: [] })
  })

  it('hides and prunes states of other leagues once a rule is bound to a league', async () => {
    const rule = { id: 'bound', itemId: 'divine', targetId: 'exalted', condition: 'above' as const, value: 1, channels: ['discord'] }
    writeConfig([rule])
    await evaluateAlertsForSnapshot(snapshot(BASE_T, { divine: 300, exalted: 1 }, 'Old'))
    await evaluateAlertsForSnapshot(snapshot(BASE_T, { divine: 300, exalted: 1 }, 'Current'))
    expect((await readAlertStates({ ruleIds: ['bound'] })).map(state => state.league).sort()).toEqual(['Current', 'Old'])

    writeConfig([{ ...rule, league: 'Current' }])
    const info = await readAlertsInfo()
    expect(info.rules[0]!.states.map(state => state.league)).toEqual(['Current'])
    expect(await readAlertStates({ ruleIds: ['bound'] })).toHaveLength(2)

    await evaluateAlertsForSnapshot(snapshot(BASE_T + HOUR_MS, { divine: 300, exalted: 1 }, 'Current'))
    expect((await readAlertStates({ ruleIds: ['bound'] })).map(state => state.league)).toEqual(['Current'])
  })

  it('records delivery errors without the webhook URL', async () => {
    writeConfig([{ id: 'fail', league: 'F', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 1, channels: ['discord'] }])
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }))
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await evaluateAlertsForSnapshot(snapshot(BASE_T, { divine: 300, exalted: 1 }, 'F'))
    const flushed = flushAlertDeliveries()
    await vi.runAllTimersAsync()
    await flushed
    vi.useRealTimers()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [state] = await readAlertStates({ league: 'F' })
    expect(state!.lastError).toBe('channel "discord" (discord) failed: HTTP 500')
    expect(state!.lastDeliveredAt).toBeNull()

    const info = await readAlertsInfo()
    expect(JSON.stringify(info)).not.toContain('secret-token')
    expect(info.rules[0]!.states[0]!.lastError).toContain('HTTP 500')
  })
})

describe('alert messages', () => {
  const rule = { id: 'r', label: 'Divine', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'below', value: 250, cooldownMinutes: 60, channels: [] } as AlertRule

  it('formats threshold and change messages with names and fields', () => {
    expect(buildAlertMessage({ rule, league: 'L', type: 'Currency', value: 240.4, rate: 240.4, triggeredAt: 0 })).toEqual({
      title: 'Divine',
      headline: 'Fell below 250 exalted',
      fields: [
        { name: 'Rate', value: '1 divine = 240 exalted' },
        { name: 'Category', value: 'Currency' },
        { name: 'League', value: 'L' }
      ],
      text: 'Divine: Fell below 250 exalted. Rate: 1 divine = 240 exalted · Category: Currency · League: L',
      tone: 'down'
    })
    const change = { ...rule, label: undefined, type: 'UniqueWeapons', condition: 'changePercent', value: 5, windowHours: 12 } as AlertRule
    const message = buildAlertMessage({
      rule: change,
      league: 'L',
      type: 'UniqueWeapons',
      value: 6.25,
      rate: 0.5,
      baseline: 0.47,
      item: { id: 'divine', name: 'Headhunter' },
      target: { id: 'exalted', name: 'Exalted Orb' },
      triggeredAt: 0
    })
    expect(message.title).toBe('Headhunter')
    expect(message.headline).toBe('Rose 6.25 % in 12 h')
    expect(message.text).toBe('Headhunter: Rose 6.25 % in 12 h. Rate: 1 Headhunter = 0.5 Exalted Orb · 12 h ago: 0.47 Exalted Orb · Threshold: +5 % · Category: Unique Weapons · League: L')
    expect(message.tone).toBe('up')
  })

  it('sends ntfy messages as markdown with icon, link and an encoded title', async () => {
    await sendAlertToChannel({ id: 'n', type: 'ntfy', url: 'https://ntfy.example/t' }, {
      rule: { ...rule, label: 'Divine Orb ↓', condition: 'above', value: 1 },
      league: 'L',
      type: 'Currency',
      value: 2,
      rate: 2,
      item: { id: 'divine', name: 'Divine Orb', image: 'https://img.example/divine.png' },
      target: { id: 'exalted', name: 'Exalted Orb' },
      url: 'https://dash.example/currency/divine',
      triggeredAt: 0
    }, 0)
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const headers = init.headers as Record<string, string>
    expect(headers.Title).toBe(`=?UTF-8?B?${Buffer.from('Divine Orb ↓').toString('base64')}?=`)
    expect(headers).toMatchObject({
      Tags: 'chart_with_upwards_trend',
      Markdown: 'yes',
      Icon: 'https://img.example/divine.png',
      Click: 'https://dash.example/currency/divine'
    })
    expect(String(init.body)).toBe('**Rose above 1 Exalted Orb**\n\n- Rate: 1 Divine Orb = 2 Exalted Orb\n- Category: Currency\n- League: L')
  })

  it('links the detail page and uses catalog names when a link base URL is set', async () => {
    writeConfig([{ id: 'linked', league: 'Link', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 1, channels: ['hook'] }])
    const runtimeAlerts = runtime.alerts as typeof runtime.alerts & { linkBaseUrl?: string }
    runtimeAlerts.linkBaseUrl = 'https://dash.example/poe2/'
    const [trigger] = await evaluateAlertsForSnapshot(snapshot(BASE_T, { divine: 300, exalted: 1 }, 'Link'))
    runtimeAlerts.linkBaseUrl = ''
    expect(trigger!.url).toBe('https://dash.example/poe2/currency/divine?league=Link&type=Currency&target=exalted')
    expect(trigger!.item).toMatchObject({ id: 'divine', name: 'Divine Orb' })
    await flushAlertDeliveries()
    const [, init] = fetchMock.mock.calls.at(-1) as unknown as [string, RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({ itemName: 'Divine Orb', targetName: 'Exalted Orb', url: trigger!.url, rate: 300 })
  })
})
