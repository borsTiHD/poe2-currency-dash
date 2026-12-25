import { chmodSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as h3 from 'h3'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AdminErrorData, AdminTrackedItemsResponse } from '~~/shared/types/poe'
import { createTestBrowser, type TestBrowser } from './helpers/browser'
import { installNitroGlobals, testStorage, useTempDatabase } from './helpers/nitro'

const ORIGIN = 'https://poe2.example.test'
const NOW = Date.UTC(2026, 11, 25, 12, 10, 0)
const db = useTempDatabase('admin')
const configPath = join(db.dir, 'tracked-items.json')
const alertsPath = join(db.dir, 'alerts.json')
const runtime = {
  serverLogLevel: 'silent',
  exchangeProvider: 'poe.ninja',
  trade: { enabled: true, itemIntervalMinutes: 120, itemsConfig: configPath, maxTrackedItems: 3 },
  snapshot: { leagues: 'Rise' },
  alerts: { enabled: true, config: alertsPath, maxRules: 100 },
  oidc: {
    issuer: 'https://id.example.test',
    clientId: 'dashboard-client',
    clientSecret: 'client-secret-value',
    redirectUrl: `${ORIGIN}/api/auth/callback`,
    adminGroup: 'poe2_admins',
    sessionSecret: 'a-long-enough-session-secret-for-tests',
    sessionHours: 8
  } as Record<string, unknown>
}
installNitroGlobals(runtime)
Object.assign(globalThis, h3)

const { startAuthSession, requireOidcConfig } = await import('~~/server/utils/authSession')
const { MAX_ADMIN_BODY_BYTES } = await import('~~/server/utils/adminRequest')
const { upsertTrackedItemQuote } = await import('~~/server/utils/tradeItemQuotes')
const { readRefreshingTrackedItems, setTrackedItemRefreshQueue } = await import('~~/server/utils/tradeItemRefresh')
const { enqueueSchedulerRetry } = await import('~~/server/utils/schedulerRetryQueue')
const { loadTrackedItemsConfig } = await import('~~/server/utils/tradeConfig')

/** Every file below `server/api/admin` with its method and route, so a new endpoint is checked without being listed here. */
const adminDir = fileURLToPath(new URL('../server/api/admin', import.meta.url))
const files = readdirSync(adminDir, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'))
const endpoints = await Promise.all(files.map(async (file) => {
  const [, name, method] = /^(.+)\.(get|post|put|patch|delete)\.ts$/.exec(file) ?? []
  if (!name || !method) throw new Error(`admin endpoint without a method in its file name: ${file}`)
  const { default: handler } = await import(join(adminDir, file)) as { default: h3.EventHandler }
  return { path: `/api/admin/${name.replace(/\/index$/, '').replace(/\[(\w+)\]/g, ':$1')}`, method: method as h3.RouterMethod, handler }
}))
const writing = endpoints.filter(endpoint => endpoint.method !== 'get')

const router = h3.createRouter()
for (const { path, method, handler } of endpoints) router.use(path, handler, method)
router.get('/test/sign-in', h3.defineEventHandler(async (event) => {
  const role = getQuery(event).role === 'user' ? 'user' : 'admin'
  await startAuthSession(event, requireOidcConfig(), { subject: 'user-1', name: 'Exile' }, role)
  return 'ok'
}))
const app = h3.createApp({ onError: () => {} })
app.use(router)
const handle = h3.toWebHandler(app)

let admin: TestBrowser

const BELT = { id: 'belt', baseType: 'Heavy Belt', note: 'by hand', maxItemLevel: null }
const OFF = { id: 'off', name: 'Headhunter', enabled: false }
const BROKEN = { id: 'broken', label: 'No base type' }
const REPEATED = { id: 'belt', name: 'Again' }

function writeConfig(content: unknown) {
  writeFileSync(configPath, typeof content === 'string' ? content : JSON.stringify(content, null, 2))
}

function readItems(): unknown[] {
  return (JSON.parse(readFileSync(configPath, 'utf8')) as { items: unknown[] }).items
}

async function send(browser: TestBrowser, method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return await browser.request(path, {
    method: method.toUpperCase(),
    headers: { origin: ORIGIN, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
  })
}

async function readState(): Promise<AdminTrackedItemsResponse> {
  const response = await admin.request('/api/admin/tracked-items')
  expect(response.status).toBe(200)
  return await response.json() as AdminTrackedItemsResponse
}

async function change(method: 'post' | 'put' | 'delete', id: string, body: Record<string, unknown> = {}) {
  const { version } = await readState()
  const path = `/api/admin/tracked-items${id ? `/${encodeURIComponent(id)}` : ''}`
  const response = method === 'delete'
    ? await send(admin, method, `${path}?version=${encodeURIComponent(version)}`)
    : await send(admin, method, path, { version, ...body })
  const json = await response.json() as AdminTrackedItemsResponse & { data?: AdminErrorData }
  return { status: response.status, state: json, error: json.data }
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  runtime.trade.enabled = true
  runtime.trade.maxTrackedItems = 3
  writeConfig({ description: 'mine', items: [BELT, OFF, BROKEN, REPEATED] })
  admin = createTestBrowser(handle)
  await admin.request('/test/sign-in')
})

afterAll(() => {
  vi.useRealTimers()
  db.cleanup()
})

describe('protection of all admin endpoints', () => {
  const url = (path: string) => path.replace(':id', 'belt')
  const alertsFile = JSON.stringify({ rules: [{ id: 'belt', itemId: 'divine', condition: 'above', value: 1, channels: ['hook'] }] })
  const readFiles = () => [readFileSync(configPath, 'utf8'), readFileSync(alertsPath, 'utf8')]

  beforeEach(() => writeFileSync(alertsPath, alertsFile))

  it('finds the endpoints', () => {
    expect(endpoints.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
      'delete /api/admin/alerts/rules/:id',
      'delete /api/admin/tracked-items/:id',
      'get /api/admin/alerts/rules',
      'get /api/admin/tracked-items',
      'post /api/admin/alerts/channels/:id/test',
      'post /api/admin/alerts/rules',
      'post /api/admin/sessions/end',
      'post /api/admin/tracked-items',
      'put /api/admin/alerts/rules/:id',
      'put /api/admin/tracked-items/:id'
    ])
  })

  it.each(endpoints)('$method $path needs an admin session and a configured login', async ({ method, path }) => {
    const before = readFiles()
    const body = method === 'get' || method === 'delete' ? undefined : {}
    const visitor = await send(createTestBrowser(handle), method, url(path), body)
    expect(visitor.status).toBe(401)
    expect(visitor.headers.get('cache-control')).toBe('no-store')
    const user = createTestBrowser(handle)
    await user.request('/test/sign-in?role=user')
    const refused = await send(user, method, url(path), body)
    expect(refused.status).toBe(403)
    expect(await refused.json()).toMatchObject({ data: { code: 'adminRequired' } })
    const secret = runtime.oidc.sessionSecret
    runtime.oidc.sessionSecret = ''
    try {
      expect((await send(admin, method, url(path), body)).status).toBe(503)
    } finally {
      runtime.oidc.sessionSecret = secret
    }
    expect(readFiles()).toEqual(before)
  })

  it.each(writing)('$method $path refuses other origins, other content types and large bodies', async ({ method, path }) => {
    const before = readFiles()
    const body = method === 'delete' ? undefined : {}
    for (const origin of ['https://evil.example.test', 'null', '']) {
      expect((await send(admin, method, url(path), body, { origin })).status, origin).toBe(403)
    }
    if (method !== 'delete') {
      expect((await send(admin, method, url(path), '{}', { 'content-type': 'text/plain' })).status).toBe(415)
      expect((await send(admin, method, url(path), '{')).status).toBe(400)
      expect((await send(admin, method, url(path), '[]')).status).toBe(400)
      expect((await send(admin, method, url(path), { text: 'x'.repeat(MAX_ADMIN_BODY_BYTES) })).status).toBe(413)
    }
    expect(readFiles()).toEqual(before)
    expect((await admin.request('/api/admin/tracked-items')).status).toBe(200)
  })
})

describe('tracked items in the admin area', () => {
  it('lists disabled items and names entries that need the file', async () => {
    const state = await readState()
    expect(state).toMatchObject({ status: 'ok', configPath, tradeEnabled: true, maxActive: 3, intervalMinutes: 120, nextRunAt: Date.UTC(2026, 11, 25, 14) })
    expect(state.items.map(item => [item.id, item.enabled])).toEqual([['belt', true], ['off', false]])
    expect(state.fileOnly).toEqual([
      { position: 3, id: 'broken', label: 'No base type', reason: 'invalid' },
      { position: 4, id: 'belt', label: null, reason: 'duplicate' }
    ])
  })

  it('creates an item that the scheduler uses at once and keeps the rest of the file', async () => {
    const { status, state } = await change('post', '', { item: { id: 'ring', baseType: 'Sapphire Ring', minItemLevel: 82, extra: 'dropped' } })
    expect(status).toBe(200)
    expect(state.items.map(item => item.id)).toEqual(['belt', 'off', 'ring'])
    expect(JSON.parse(readFileSync(configPath, 'utf8'))).toEqual({
      description: 'mine',
      items: [BELT, OFF, BROKEN, REPEATED, { id: 'ring', baseType: 'Sapphire Ring', rarity: 'normal', minItemLevel: 82, instantBuyout: true, onlineOnly: true, enabled: true }]
    })
    expect((await loadTrackedItemsConfig()).items.map(item => item.id)).toEqual(['belt', 'ring'])
  })

  it('changes one entry only, never its id', async () => {
    const { status } = await change('put', 'belt', { item: { id: 'other', baseType: 'Heavy Belt', label: 'Belt', minQuality: 20 } })
    expect(status).toBe(200)
    expect(readItems()).toEqual([{ ...BELT, label: 'Belt', minQuality: 20 }, OFF, BROKEN, REPEATED])
  })

  it('switches an item without touching its other values', async () => {
    writeConfig({ items: [{ ...BELT, minQuality: 150 }] })
    expect((await change('put', 'belt', { enabled: false })).status).toBe(200)
    expect(readItems()).toEqual([{ ...BELT, minQuality: 150, enabled: false }])
  })

  it('handles ids written by hand', async () => {
    writeConfig({ items: [{ id: 'My Belt/1 %', baseType: 'Heavy Belt' }] })
    expect((await change('put', 'My Belt/1 %', { item: { baseType: 'Heavy Belt', label: 'Belt' } })).status).toBe(200)
    expect(readItems()).toEqual([{ id: 'My Belt/1 %', baseType: 'Heavy Belt', label: 'Belt' }])
    expect((await change('delete', 'My Belt/1 %')).status).toBe(200)
    expect(readItems()).toEqual([])
  })

  it('deletes only the first entry of an id', async () => {
    expect((await change('delete', 'belt')).status).toBe(200)
    expect(readItems()).toEqual([OFF, BROKEN, REPEATED])
    expect((await change('delete', 'unknown')).status).toBe(404)
  })

  it('names invalid fields and ids that exist already', async () => {
    expect(await change('post', '', { item: { id: 'Bad Id' } })).toMatchObject({ status: 422, error: { code: 'validation', errors: { id: 'idFormat', baseType: 'required' } } })
    expect(await change('put', 'belt', { item: { baseType: 'Heavy Belt', minQuality: -1 } })).toMatchObject({ status: 422, error: { errors: { minQuality: 'range' } } })
    for (const id of ['belt', 'off', 'broken']) {
      expect(await change('post', '', { item: { id, baseType: 'Heavy Belt' } }), id).toMatchObject({ status: 422, error: { errors: { id: 'taken' } } })
    }
    expect((await change('put', 'belt')).status).toBe(400)
    expect(readItems()).toEqual([BELT, OFF, BROKEN, REPEATED])
  })

  it('limits active items, but keeps longer lists written by hand editable', async () => {
    writeConfig({ items: [BELT, OFF, ...['a', 'b', 'c'].map(id => ({ id, baseType: 'Ring' }))] })
    const limit = { status: 422, error: { errors: { enabled: 'limit' } } }
    expect(await change('post', '', { item: { id: 'new', baseType: 'Ring' } })).toMatchObject(limit)
    expect(await change('put', 'off', { enabled: true })).toMatchObject(limit)
    expect((await change('post', '', { item: { id: 'new', baseType: 'Ring', enabled: false } })).status).toBe(200)
    expect((await change('put', 'a', { item: { baseType: 'Ring', label: 'A' } })).status).toBe(200)
    expect((await loadTrackedItemsConfig()).items).toHaveLength(4)
  })

  it('answers 409 after a change by hand and never overwrites a damaged file', async () => {
    const { version } = await readState()
    writeConfig({ items: [OFF] })
    const conflict = await send(admin, 'put', '/api/admin/tracked-items/off', { version, enabled: true })
    expect(conflict.status).toBe(409)
    expect((await conflict.json() as { data: AdminErrorData }).data).toEqual({ code: 'conflict' })
    expect((await send(admin, 'delete', '/api/admin/tracked-items/off')).status).toBe(400)
    for (const content of ['{ broken', '{ "items": "text" }']) {
      writeConfig(content)
      expect(await readState()).toMatchObject({ status: 'invalid', items: [], fileOnly: [] })
      expect(await change('post', '', { item: { id: 'ring', baseType: 'Ring' } })).toMatchObject({ status: 409, error: { code: 'invalid' } })
      expect(readFileSync(configPath, 'utf8')).toBe(content)
    }
  })

  it.skipIf(process.getuid?.() === 0)('shows a read-only file', async () => {
    chmodSync(configPath, 0o444)
    try {
      expect(await readState()).toMatchObject({ status: 'readOnly', items: [{ id: 'belt' }, { id: 'off' }] })
      expect(await change('delete', 'off')).toMatchObject({ status: 409, error: { code: 'readOnly' } })
    } finally {
      chmodSync(configPath, 0o644)
    }
  })

  it('names ids with stored prices and drops the cached prices after a change', async () => {
    await upsertTrackedItemQuote({ league: 'Rise', profileId: 'gone', updatedAt: NOW, price: 1 })
    const cacheKey = '/cache:nitro/handlers:poe2-exchange:exchangepoeninjaRiseTrackedItems.json'
    await testStorage.setItem(cacheKey, {})
    expect((await readState()).idsWithHistory).toEqual(['gone'])
    expect(testStorage.items.has(cacheKey)).toBe(true)
    await change('delete', 'off')
    expect(testStorage.items.has(cacheKey)).toBe(false)
  })

  it('fetches the price at once when an item becomes active or gets another search, not for a new name', async () => {
    const refreshed = async (method: 'post' | 'put' | 'delete', id: string, body?: Record<string, unknown>) => {
      setTrackedItemRefreshQueue(null)
      setTrackedItemRefreshQueue(() => {})
      const { state } = await change(method, id, body)
      return state.refreshing
    }
    try {
      expect(await refreshed('post', '', { item: { id: 'ring', baseType: 'Ring' } })).toEqual(['ring'])
      expect(await refreshed('post', '', { item: { id: 'later', baseType: 'Ring', enabled: false } })).toEqual([])
      expect(await refreshed('put', 'ring', { item: { baseType: 'Ring', label: 'My ring' } })).toEqual([])
      expect(await refreshed('put', 'ring', { item: { baseType: 'Ring', label: 'My ring', minItemLevel: 80 } })).toEqual(['ring'])
      expect(await refreshed('put', 'off', { item: { name: 'Mageblood', enabled: false } })).toEqual([])
      expect(await refreshed('put', 'off', { enabled: true })).toEqual(['off'])
      expect(await refreshed('put', 'off', { enabled: false })).toEqual([])
      expect(await refreshed('delete', 'ring')).toEqual([])
      expect(await refreshed('post', '', { item: { id: 'Bad Id', baseType: 'Ring' } })).toBeUndefined()
      expect(readRefreshingTrackedItems()).toEqual([])
    } finally {
      setTrackedItemRefreshQueue(null)
    }
  })

  it('names failed price requests without secrets', async () => {
    await enqueueSchedulerRetry({ task: 'snapshot:trade-items', league: 'Rise', queryKey: 'belt', error: null, errorMessage: 'failed token=abc', expiresAt: NOW + 60 * 60 * 1000, now: NOW })
    expect((await readState()).retries).toEqual([{ id: 'belt', league: 'Rise', error: 'failed token=***', nextRetryAt: expect.any(Number) }])
  })

  it('works without the trade integration', async () => {
    runtime.trade.enabled = false
    expect(await readState()).toMatchObject({ tradeEnabled: false, nextRunAt: null })
    expect((await change('delete', 'off')).status).toBe(200)
    expect(existsSync(`${configPath}.bak`)).toBe(true)
  })
})

describe('POST /api/admin/sessions/end', () => {
  it('signs out every admin including the caller', async () => {
    const other = createTestBrowser(handle)
    await other.request('/test/sign-in')
    expect((await send(admin, 'post', '/api/admin/sessions/end', {})).status).toBe(200)
    expect((await admin.request('/api/admin/tracked-items')).status).toBe(401)
    expect((await other.request('/api/admin/tracked-items')).status).toBe(401)
    await other.request('/test/sign-in')
    expect((await other.request('/api/admin/tracked-items')).status).toBe(200)
  })
})
