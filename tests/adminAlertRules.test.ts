import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminAlertRulesResponse, AdminErrorData } from '~~/shared/types/poe'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('admin-alerts')
const configPath = join(db.dir, 'alerts.json')
const runtime = {
  serverLogLevel: 'silent',
  snapshot: { leagues: 'Rise', intervalMinutes: 60, retentionDays: 125 },
  alerts: { enabled: true, config: configPath, maxRules: 3, notifyTimeoutMs: 2000 }
}
installNitroGlobals(runtime)

const { createAlertRule, deleteAlertRule, readAdminAlertRules, testAlertChannel, updateAlertRule } = await import('~~/server/utils/adminAlertRules')
const { loadAlertsConfig, resetAlertsConfigCache } = await import('~~/server/utils/alertConfig')
const { evaluateAlertsForSnapshot } = await import('~~/server/utils/alertEvaluator')
const { flushAlertDeliveries } = await import('~~/server/utils/alertNotifier')
const { deleteAlertStates, readAlertStates, writeAlertCheck, writeAlertDelivery } = await import('~~/server/utils/alertState')
const { upsertItemCatalog } = await import('~~/server/utils/itemCatalog')

const T = Date.UTC(2026, 11, 25, 12)
const SECRETS = ['hooks.example', 'secret-path', 'tk_secret', 'broken-address']
const CHANNELS = {
  discord: { type: 'discord', url: 'https://hooks.example/secret-path' },
  phone: { type: 'ntfy', url: 'https://hooks.example/secret-path', token: 'tk_secret', enabled: false },
  typo: { type: 'broken-address', url: 'broken-address' }
}
const HIGH = { id: 'high', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 300, channels: ['discord'], note: 'by hand' }
const OFF = { id: 'off', label: 'Off', type: 'Runes', itemId: 'rune', condition: 'gggStockBelow', value: 5, channels: ['phone', 'gone'], enabled: false }
const BROKEN = { id: 'broken', label: 'No item' }
const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))

function writeConfig(content: unknown) {
  writeFileSync(configPath, typeof content === 'string' ? content : JSON.stringify(content, null, 2))
}
const readFile = () => JSON.parse(readFileSync(configPath, 'utf8')) as { rules: unknown[] }

interface Outcome { state?: AdminAlertRulesResponse, status: number, data?: AdminErrorData }

/** Runs a change with the current file version; every answer is searched for addresses and tokens. */
async function change(run: (version: string) => Promise<AdminAlertRulesResponse>): Promise<Outcome> {
  const { version } = await readAdminAlertRules()
  const outcome = await run(version).then(
    (state): Outcome => ({ state, status: 200 }),
    (err: { statusCode?: number, data?: AdminErrorData }): Outcome => {
      if (!err.statusCode) throw err
      return { status: err.statusCode, data: err.data }
    }
  )
  const text = JSON.stringify(outcome)
  for (const secret of SECRETS) expect(text).not.toContain(secret)
  return outcome
}
const create = (rule: Record<string, unknown>) => change(version => createAlertRule({ version, rule }))
const update = (id: string, body: Record<string, unknown>) => change(version => updateAlertRule(id, { version, ...body }))
const remove = (id: string) => change(version => deleteAlertRule(id, version))

beforeEach(async () => {
  vi.stubGlobal('fetch', fetchMock)
  fetchMock.mockClear()
  runtime.alerts.enabled = true
  writeConfig({ description: 'mine', channels: CHANNELS, rules: [HIGH, OFF, BROKEN] })
  for (const id of ['high', 'off', 'new']) await deleteAlertStates(id)
})

afterAll(() => {
  vi.unstubAllGlobals()
  db.cleanup()
})

describe('alert rules in the admin area', () => {
  it('lists rules with names and states and channels without addresses', async () => {
    await upsertItemCatalog('Rise', 'Runes', [{ id: 'rune', name: 'Iron Rune', image: 'https://img.example/rune.png' }])
    await writeAlertCheck({ league: 'Rise', ruleId: 'high', active: true, lastValue: 310, checkedAt: T, triggeredAt: T })
    await writeAlertDelivery({ league: 'Rise', ruleId: 'high', error: 'POST https://img.example/x?token=tk_secret failed' })
    const state = await readAdminAlertRules()
    expect(state).toMatchObject({ status: 'ok', enabled: true, configPath, maxRules: 3 })
    expect(state.channels).toEqual([
      { id: 'discord', type: 'discord', status: 'active' },
      { id: 'phone', type: 'ntfy', status: 'off' },
      { id: 'typo', type: null, status: 'invalid' }
    ])
    expect(state.rules).toMatchObject([
      { id: 'high', enabled: true, item: { name: 'Divine Orb' }, target: { name: 'Exalted Orb' }, states: [{ league: 'Rise', active: true, lastTriggeredAt: T }] },
      { id: 'off', enabled: false, channels: ['phone', 'gone'], item: { name: 'Iron Rune', image: 'https://img.example/rune.png' }, states: [] }
    ])
    expect(state.fileOnly).toEqual([{ position: 3, id: 'broken', label: 'No item', reason: 'invalid' }])
    for (const secret of SECRETS) expect(JSON.stringify(state)).not.toContain(secret)
  })

  it('creates a rule the next check uses and keeps the rest of the file', async () => {
    await writeAlertCheck({ league: 'Rise', ruleId: 'new', active: true, lastValue: 1, checkedAt: T })
    const rule = { id: 'new', type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'below', value: 200, channels: ['discord'] }
    expect((await loadAlertsConfig()).rules.map(entry => entry.id)).toEqual(['high'])
    const { state } = await create({ ...rule, url: 'dropped' })
    expect(state?.rules.map(entry => entry.id)).toEqual(['high', 'off', 'new'])
    expect(readFile()).toEqual({
      description: 'mine',
      channels: CHANNELS,
      rules: [HIGH, OFF, BROKEN, { ...rule, cooldownMinutes: 60, enabled: true }]
    })
    expect(await readAlertStates({ ruleIds: ['new'] })).toEqual([])
    expect((await loadAlertsConfig()).rules.map(entry => entry.id)).toEqual(['high', 'new'])
  })

  it('switches a rule without touching anything else', async () => {
    expect((await update('off', { enabled: true })).status).toBe(200)
    expect(readFile().rules).toEqual([HIGH, { ...OFF, enabled: true }, BROKEN])
    expect((await update('high', {})).status).toBe(400)
    expect((await update('broken', { enabled: true })).status).toBe(404)
  })

  it('deletes a rule with its state', async () => {
    await writeAlertCheck({ league: 'Rise', ruleId: 'high', active: true, lastValue: 1, checkedAt: T })
    expect((await remove('high')).status).toBe(200)
    expect(readFile().rules).toEqual([OFF, BROKEN])
    expect(await readAlertStates({ ruleIds: ['high'] })).toEqual([])
    expect((await remove('high')).status).toBe(404)
  })

  const base = { type: 'Currency', itemId: 'divine', targetId: 'exalted', condition: 'above', value: 300, channels: ['discord'] }
  it.each([
    [{ value: 310 }, true],
    [{ condition: 'below' }, true],
    [{ condition: 'changePercent', value: 5 }, true],
    [{ itemId: 'mirror' }, true],
    [{ targetId: 'chaos' }, true],
    [{ league: 'Rise' }, true],
    [{ type: 'Runes' }, true],
    [{ label: 'High' }, false],
    [{ cooldownMinutes: 5 }, false],
    [{ channels: ['discord', 'phone'] }, false],
    [{ enabled: false }, false]
  ])('after %j the state is deleted: %s', async (changed, deleted) => {
    await writeAlertCheck({ league: 'Rise', ruleId: 'high', active: true, lastValue: 310, checkedAt: T, triggeredAt: T })
    await writeAlertCheck({ league: 'Rise', ruleId: 'off', active: true, lastValue: 1, checkedAt: T })
    expect((await update('high', { rule: { ...base, ...changed } })).status).toBe(200)
    expect(await readAlertStates({ ruleIds: ['high'] })).toHaveLength(deleted ? 0 : 1)
    expect(await readAlertStates({ ruleIds: ['off'] })).toHaveLength(1)
  })

  it('reports again after a new threshold that is already exceeded', async () => {
    const check = (hours: number) => evaluateAlertsForSnapshot({ league: 'Rise', type: 'Currency', t: T + hours * 3_600_000, rates: { divine: 400, exalted: 1 } })
    expect(await check(0)).toHaveLength(1)
    expect(await check(2)).toHaveLength(0)
    await update('high', { rule: { ...base, label: 'Same trigger' } })
    expect(await check(4)).toHaveLength(0)
    await update('high', { rule: { ...base, value: 350 } })
    expect(await check(6)).toHaveLength(1)
    await flushAlertDeliveries()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('names invalid fields, used ids and unknown channels', async () => {
    const rule = { id: 'new', ...base }
    const refused = (errors: object) => ({ status: 422, data: { code: 'validation', errors } })
    expect(await create({ ...rule, id: 'Bad Id', value: 0 })).toEqual(refused({ id: 'idFormat', value: 'positive' }))
    for (const id of ['high', 'off', 'broken']) expect(await create({ ...rule, id })).toEqual(refused({ id: 'taken' }))
    expect(await create({ ...rule, channels: ['gone'] })).toEqual(refused({ channels: 'unknownChannel' }))
    expect(await update('high', { rule: { ...base, channels: ['gone'] } })).toEqual(refused({ channels: 'unknownChannel' }))
    expect(readFile().rules).toEqual([HIGH, OFF, BROKEN])
    // A channel the rule already names may stay.
    expect((await update('off', { rule: { ...base, channels: ['gone'] } })).status).toBe(200)
  })

  it('limits enabled rules only when one is turned on', async () => {
    const rules = ['a', 'b', 'c', 'd'].map(id => ({ ...HIGH, id }))
    writeConfig({ channels: CHANNELS, rules: [...rules, OFF] })
    const limit = { status: 422, data: { code: 'validation', errors: { enabled: 'limit' } } }
    expect(await create({ id: 'new', ...base })).toEqual(limit)
    expect(await update('off', { enabled: true })).toEqual(limit)
    expect((await create({ id: 'new', ...base, enabled: false })).status).toBe(200)
    expect((await update('d', { rule: { ...base, label: 'D' } })).status).toBe(200)
  })

  it('refuses outdated versions and never overwrites a damaged file', async () => {
    const { version } = await readAdminAlertRules()
    writeConfig({ channels: CHANNELS, rules: [OFF] })
    await expect(updateAlertRule('off', { version, enabled: true })).rejects.toMatchObject({ statusCode: 409, data: { code: 'conflict' } })
    await expect(deleteAlertRule('off', undefined)).rejects.toMatchObject({ statusCode: 400 })
    for (const content of ['{ broken', '{ "rules": "text" }']) {
      writeConfig(content)
      expect(await readAdminAlertRules()).toMatchObject({ status: 'invalid', rules: [], fileOnly: [] })
      expect(await create({ id: 'new', ...base })).toEqual({ status: 409, data: { code: 'invalid' } })
      expect(readFileSync(configPath, 'utf8')).toBe(content)
    }
  })

  it('creates the file only while alerts are on', async () => {
    rmSync(configPath)
    runtime.alerts.enabled = false
    expect(await readAdminAlertRules()).toMatchObject({ enabled: false, status: 'unreadable', rules: [], channels: [] })
    expect(existsSync(configPath)).toBe(false)
    runtime.alerts.enabled = true
    const state = await readAdminAlertRules()
    expect(state.channels).toEqual([{ id: 'discord', type: 'discord', status: 'off' }])
    expect(state.rules.every(rule => !rule.enabled)).toBe(true)
  })
})

describe('test messages', () => {
  const channels = {
    discord: CHANNELS.discord,
    phone: { type: 'ntfy', url: 'https://hooks.example/secret-path', token: 'tk_secret' },
    hook: { type: 'generic', url: 'https://hooks.example/secret-path' },
    off: { ...CHANNELS.discord, enabled: false }
  }
  const sent = () => {
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: Record<string, string>, body: string }]
    return { url, ...init }
  }

  beforeEach(() => {
    writeConfig({ channels, rules: [] })
    resetAlertsConfigCache()
  })

  it('posts a message of its own kind to every channel type', async () => {
    expect(await testAlertChannel('discord')).toEqual({ ok: true })
    expect(sent().url).toBe(channels.discord.url)
    expect(JSON.parse(sent().body)).toMatchObject({ allowed_mentions: { parse: [] }, embeds: [{ title: 'Test message' }] })
    fetchMock.mockClear()
    await testAlertChannel('phone')
    expect(sent().headers).toMatchObject({ Title: 'Test message', Authorization: 'Bearer tk_secret' })
    fetchMock.mockClear()
    await testAlertChannel('hook')
    expect(JSON.parse(sent().body)).toMatchObject({ event: 'poe2-currency-dash.test', triggeredAt: expect.any(Number) })
  })

  it('names the reason of a failure without the address and does not try again', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }))
    expect(await testAlertChannel('discord')).toEqual({ ok: false, reason: 'http', status: 404 })
    fetchMock.mockRejectedValueOnce(new DOMException('late', 'TimeoutError'))
    expect(await testAlertChannel('discord')).toEqual({ ok: false, reason: 'timeout' })
    fetchMock.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }))
    expect(await testAlertChannel('discord')).toEqual({ ok: false, reason: 'network', code: 'ENOTFOUND' })
    fetchMock.mockRejectedValueOnce(new TypeError('bad https://hooks.example/secret-path'))
    expect(await testAlertChannel('discord')).toEqual({ ok: false, reason: 'network', code: null })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('refuses channels that are off or unknown and everything while alerts are off', async () => {
    for (const id of ['off', 'gone', '__proto__']) await expect(testAlertChannel(id), id).rejects.toMatchObject({ statusCode: 404 })
    runtime.alerts.enabled = false
    await expect(testAlertChannel('discord')).rejects.toMatchObject({ statusCode: 404 })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
