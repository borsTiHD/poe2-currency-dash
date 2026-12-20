import { afterAll, describe, expect, it } from 'vitest'
import { SNAPSHOT_DAY_MS } from '~~/shared/types/constants'
import { readItemCatalog, upsertItemCatalog } from '~~/server/utils/itemCatalog'
import { UNRECORDED_SNAPSHOT_GRACE_MS, appendSnapshot, pruneSnapshotStorage, readSnapshotMeta } from '~~/server/utils/snapshotStore'
import { installNitroGlobals, useTempDatabase } from './helpers/nitro'

const db = useTempDatabase('snapshot-prune')
installNitroGlobals({ snapshot: { intervalMinutes: 60, retentionDays: 30 } })
const NOW = Math.floor(Date.now() / 3_600_000) * 3_600_000

afterAll(() => db.cleanup())

async function store(league: string, type: 'Currency' | 'Runes', t: number) {
  await appendSnapshot({ t, league, type, rates: { divine: 1, exalted: 0.005 } })
}

describe('pruneSnapshotStorage', () => {
  it('drops expired rows of every pair and unrecorded pairs after the grace period', async () => {
    await store('Rise', 'Currency', NOW)
    await store('Rise', 'Runes', NOW - 10 * SNAPSHOT_DAY_MS)
    await store('Old', 'Currency', NOW - UNRECORDED_SNAPSHOT_GRACE_MS - 3_600_000)
    await store('Recent', 'Currency', NOW - SNAPSHOT_DAY_MS)
    await upsertItemCatalog('Old', 'Currency', [{ id: 'exalted', name: 'Exalted Orb' }])
    await store('Dead', 'Currency', NOW - 40 * SNAPSHOT_DAY_MS)

    const retentionOnly = await pruneSnapshotStorage({ now: NOW })
    expect(retentionOnly.removedPairs).toEqual([])
    expect((await readSnapshotMeta('Dead', 'Currency')).count).toBe(0)
    expect((await readSnapshotMeta('Old', 'Currency')).count).toBe(1)

    const result = await pruneSnapshotStorage({ now: NOW, recorded: { leagues: ['Rise'], types: ['Currency'] } })
    expect(result.removedPairs.map(pair => `${pair.league}/${pair.type}`).sort()).toEqual(['Old/Currency', 'Rise/Runes'])
    expect((await readSnapshotMeta('Rise', 'Currency')).count).toBe(1)
    expect((await readSnapshotMeta('Rise', 'Runes')).count).toBe(0)
    expect((await readSnapshotMeta('Old', 'Currency')).count).toBe(0)
    expect((await readSnapshotMeta('Recent', 'Currency')).count).toBe(1)
    expect((await readItemCatalog('Old', 'Currency')).size).toBe(0)
  })
})
