import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  enabled: true,
  steps: [] as string[],
  snapshot: undefined as ((value: unknown) => unknown) | undefined,
  hours: undefined as ((value: unknown) => unknown) | undefined,
  evaluateSnapshot: vi.fn(),
  evaluateHours: vi.fn()
}))
vi.mock('~~/server/utils/alertConfig', () => ({ ensureAlertsConfigFile: async () => {}, resolveAlertsEnabled: () => mocks.enabled }))
vi.mock('~~/server/utils/alertEvaluator', () => ({ evaluateAlertsForSnapshot: mocks.evaluateSnapshot, evaluateGggAlerts: mocks.evaluateHours }))
vi.mock('~~/server/utils/alertNotifier', () => ({ flushAlertDeliveries: async () => mocks.steps.push('flush') }))
vi.mock('~~/server/utils/snapshotStore', () => ({
  onSnapshotStored: (listener: typeof mocks.snapshot) => {
    mocks.snapshot = listener
    return () => mocks.steps.push('snapshots')
  }
}))
vi.mock('~~/server/utils/gggExchangeTask', () => ({
  onGggHoursStored: (listener: typeof mocks.hours) => {
    mocks.hours = listener
    return () => mocks.steps.push('hours')
  }
}))

vi.stubGlobal('defineNitroPlugin', (plugin: unknown) => plugin)
const plugin = (await import('~~/server/plugins/alerts')).default as unknown as (app: unknown) => void

/** Starts the plugin and returns what runs when the server stops. */
function start() {
  let close = async () => {}
  plugin({ hooks: { hook: (_: string, run: typeof close) => {
    close = run
  } } })
  return () => close()
}

beforeEach(() => {
  mocks.enabled = true
  mocks.steps.length = 0
  mocks.snapshot = mocks.hours = undefined
})

describe('alerts plugin', () => {
  it('checks the rules for new snapshots and exchange hours', () => {
    start()
    mocks.snapshot!('snapshot')
    mocks.hours!('hours')
    expect(mocks.evaluateSnapshot).toHaveBeenCalledExactlyOnceWith('snapshot')
    expect(mocks.evaluateHours).toHaveBeenCalledExactlyOnceWith('hours')
  })

  it('stops listening before it sends what is waiting when the server stops', async () => {
    await start()()
    expect(mocks.steps).toEqual(['snapshots', 'hours', 'flush'])
  })

  it('does nothing when alerts are switched off', async () => {
    mocks.enabled = false
    await start()()
    expect([mocks.snapshot, mocks.hours, mocks.steps]).toEqual([undefined, undefined, []])
  })
})
