import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installNitroGlobals } from './helpers/nitro'

const runTask = vi.fn<(name: string, options: { payload: Record<string, unknown> }) => Promise<unknown>>()
const ensureTrackedItemsConfigFile = vi.fn(async () => ({ path: '/tmp/tracked-items.json', created: false }))
let tradeEnabled = true

vi.mock('~~/server/utils/tradeConfig', async original => ({
  ...await original<object>(),
  ensureTrackedItemsConfigFile: () => ensureTrackedItemsConfigFile(),
  resolveTradeEnabled: () => tradeEnabled,
  resolveTradeItemIntervalMinutes: () => 120
}))
const closeDb = vi.fn(async () => {})
vi.mock('~~/server/utils/db', async original => ({ ...await original<object>(), closeDb: () => closeDb() }))

installNitroGlobals({ snapshot: { intervalMinutes: 60 } })
const globals = globalThis as unknown as Record<string, unknown>
globals.defineNitroPlugin = (plugin: unknown) => plugin
globals.runTask = (name: string, options: { payload: Record<string, unknown> }) => runTask(name, options)

type Plugin = (nitroApp: { hooks: { hook: (name: string, fn: () => unknown) => void } }) => void
const snapshotPlugin = (await import('~~/server/plugins/snapshotScheduler')).default as unknown as Plugin
const databasePlugin = (await import('~~/server/plugins/database')).default as unknown as Plugin
const gggPlugin = (await import('~~/server/plugins/gggExchangeScheduler')).default as unknown as Plugin
const { TASK_STOP_TIMEOUT_MS } = await import('~~/server/utils/shutdown')
const tradePlugin = (await import('~~/server/plugins/tradeScheduler')).default as unknown as Plugin

const { readRefreshingTrackedItems, requestTrackedItemRefresh } = await import('~~/server/utils/tradeItemRefresh')

const START = Date.UTC(2026, 11, 17, 10, 59, 50)
let closeHooks: Array<() => unknown> = []

function startPlugins(...plugins: Plugin[]) {
  const app: Parameters<Plugin>[0] = { hooks: { hook: (name, fn) => {
    if (name === 'close') closeHooks.push(fn)
  } } }
  for (const plugin of plugins) plugin(app)
}

const startPlugin = (plugin: Plugin) => startPlugins(plugin)

function regularPayloads(task: string) {
  return runTask.mock.calls
    .filter(([name, options]) => name === task && options.payload.retry !== true)
    .map(([, options]) => options.payload)
}

function retryCount(task: string) {
  return runTask.mock.calls.filter(([name, options]) => name === task && options.payload.retry === true).length
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(START)
  runTask.mockReset().mockResolvedValue({ result: {} })
  ensureTrackedItemsConfigFile.mockClear()
  closeDb.mockClear()
  tradeEnabled = true
  closeHooks = []
})

afterEach(() => {
  for (const hook of closeHooks) hook()
  vi.useRealTimers()
})

describe('snapshot scheduler plugin', () => {
  it('runs a startup catch-up, then aligns runs to interval boundaries and polls retries', async () => {
    startPlugin(snapshotPlugin)
    expect(runTask).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(5000)
    expect(regularPayloads('snapshot:exchange')).toEqual([{ startup: true }])

    await vi.advanceTimersByTimeAsync(5000)
    expect(regularPayloads('snapshot:exchange')).toEqual([{ startup: true }, { scheduledTime: Date.UTC(2026, 11, 17, 11, 0, 0) }])
    expect(retryCount('snapshot:exchange')).toBe(0)

    await vi.advanceTimersByTimeAsync(5000)
    expect(retryCount('snapshot:exchange')).toBe(1)

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(regularPayloads('snapshot:exchange')).toHaveLength(3)
    expect(regularPayloads('snapshot:exchange')[2]).toEqual({ scheduledTime: Date.UTC(2026, 11, 17, 12, 0, 0) })
  })

  it('never runs task executions in parallel', async () => {
    let release: () => void = () => {}
    runTask.mockImplementationOnce(() => new Promise((resolve) => {
      release = () => resolve({ result: {} })
    }))
    startPlugin(snapshotPlugin)
    await vi.advanceTimersByTimeAsync(5000)
    expect(runTask).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(60_000)
    expect(runTask).toHaveBeenCalledTimes(1)

    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(runTask.mock.calls.length).toBeGreaterThan(1)
  })

  it('keeps scheduling after a failing task and stops on close', async () => {
    runTask.mockRejectedValueOnce(new Error('boom'))
    startPlugin(snapshotPlugin)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(regularPayloads('snapshot:exchange')).toHaveLength(2)

    for (const hook of closeHooks) hook()
    const calls = runTask.mock.calls.length
    await vi.advanceTimersByTimeAsync(3 * 60 * 60 * 1000)
    expect(runTask.mock.calls.length).toBe(calls)
  })
})

describe('trade scheduler plugin', () => {
  it('does nothing when trade is disabled', async () => {
    tradeEnabled = false
    startPlugin(tradePlugin)
    await vi.advanceTimersByTimeAsync(3 * 60 * 60 * 1000)
    expect(runTask).not.toHaveBeenCalled()
    expect(ensureTrackedItemsConfigFile).not.toHaveBeenCalled()
  })

  it('ensures the config file, runs at startup and on 120 minute boundaries', async () => {
    startPlugin(tradePlugin)
    expect(ensureTrackedItemsConfigFile).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(regularPayloads('snapshot:trade-items')).toEqual([{ startup: true }])

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000)
    expect(regularPayloads('snapshot:trade-items')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(regularPayloads('snapshot:trade-items')).toEqual([{ startup: true }, { scheduledTime: Date.UTC(2026, 11, 17, 12, 0, 0) }])

    await vi.advanceTimersByTimeAsync(119 * 60 * 1000)
    expect(regularPayloads('snapshot:trade-items')).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(60 * 1000)
    expect(regularPayloads('snapshot:trade-items')[2]).toEqual({ scheduledTime: Date.UTC(2026, 11, 17, 14, 0, 0) })
    expect(retryCount('snapshot:trade-items')).toBeGreaterThan(0)
  })

  it('fetches changed items at once, in one run and never next to another run', async () => {
    startPlugin(tradePlugin)
    let finishStartup: () => void = () => {}
    runTask.mockImplementationOnce(() => new Promise((resolve) => {
      finishStartup = () => resolve({ result: {} })
    }))
    await vi.advanceTimersByTimeAsync(5000)

    requestTrackedItemRefresh('belt')
    requestTrackedItemRefresh('ring')
    requestTrackedItemRefresh('belt')
    await vi.advanceTimersByTimeAsync(0)
    expect(runTask).toHaveBeenCalledTimes(1)
    expect(readRefreshingTrackedItems()).toEqual(['belt', 'ring'])

    let finishRefresh: () => void = () => {}
    runTask.mockImplementationOnce(() => new Promise((_, reject) => {
      finishRefresh = () => reject(new Error('boom'))
    }))
    finishStartup()
    await vi.advanceTimersByTimeAsync(0)
    expect(runTask).toHaveBeenCalledTimes(2)
    expect(runTask.mock.calls[1]).toEqual(['snapshot:trade-items', { payload: { profileIds: ['belt', 'ring'] } }])

    // Changed again while its old search is still running.
    requestTrackedItemRefresh('ring')
    expect(readRefreshingTrackedItems()).toEqual(['belt', 'ring'])
    finishRefresh()
    await vi.advanceTimersByTimeAsync(0)
    expect(runTask.mock.calls[2]).toEqual(['snapshot:trade-items', { payload: { profileIds: ['ring'] } }])
    expect(readRefreshingTrackedItems()).toEqual([])
  })

  it('ignores changed items while no scheduler runs', () => {
    requestTrackedItemRefresh('belt')
    expect(readRefreshingTrackedItems()).toEqual([])
  })
})

describe('stopping the server', () => {
  /** Database first, like the order of the file names. */
  const plugins = [databasePlugin, gggPlugin, snapshotPlugin, tradePlugin]
  const FIRST_RUN: Record<string, number> = { 'snapshot:ggg-exchange': 20_000, 'snapshot:exchange': 5000, 'snapshot:trade-items': 5000 }

  function close() {
    for (const hook of closeHooks) void hook()
  }

  it.each(Object.entries(FIRST_RUN))('closes the database after the running task %s and starts nothing new', async (task, firstRun) => {
    let finish: () => void = () => {}
    runTask.mockImplementation(name => name !== task
      ? Promise.resolve({ result: {} })
      : new Promise((resolve) => {
          finish = () => resolve({ result: {} })
        }))
    startPlugins(...plugins)
    // Long enough for another run to wait behind the first one.
    await vi.advanceTimersByTimeAsync(firstRun + 15_000)
    const calls = runTask.mock.calls.length
    close()
    await vi.advanceTimersByTimeAsync(TASK_STOP_TIMEOUT_MS - 1)
    expect(closeDb).not.toHaveBeenCalled()
    finish()
    await vi.advanceTimersByTimeAsync(0)
    expect(closeDb).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3 * 60 * 60 * 1000)
    expect(runTask.mock.calls.length).toBe(calls)
  })

  it('does not wait forever for a task', async () => {
    runTask.mockImplementation(() => new Promise(() => {}))
    startPlugins(...plugins)
    await vi.advanceTimersByTimeAsync(5000)
    close()
    await vi.advanceTimersByTimeAsync(TASK_STOP_TIMEOUT_MS)
    expect(closeDb).toHaveBeenCalledTimes(1)
  })

  it('closes the database at once without a running task', async () => {
    startPlugins(...plugins)
    close()
    await vi.advanceTimersByTimeAsync(0)
    expect(closeDb).toHaveBeenCalledTimes(1)
  })
})
