import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, watch } from 'vue'
import { useQuerySync } from '~/composables/useQuerySync'

const replace = vi.fn()

beforeEach(() => {
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useRoute', () => ({ query: { league: 'Rise' } }))
  vi.stubGlobal('useRouter', () => ({ replace }))
})
afterEach(() => vi.unstubAllGlobals())

function setup() {
  const league = ref('')
  const settingsLoaded = ref(false)
  const read = vi.fn((query: Record<string, unknown>) => {
    league.value = String(query.league)
  })
  const { queryApplied } = useQuerySync({ settingsLoaded, read, write: () => ({ league: league.value }) })
  return { league, settingsLoaded, read, queryApplied }
}

describe('useQuerySync', () => {
  it('reads the URL at once and again over the stored settings', async () => {
    const { league, settingsLoaded, read, queryApplied } = setup()
    expect([league.value, queryApplied.value]).toEqual(['Rise', false])

    league.value = 'Standard'
    settingsLoaded.value = true
    await nextTick()
    expect([league.value, queryApplied.value]).toEqual(['Rise', true])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('writes the URL only after the stored settings are there', async () => {
    const { league, settingsLoaded } = setup()
    league.value = 'Standard'
    await nextTick()
    expect(replace).not.toHaveBeenCalled()

    settingsLoaded.value = true
    await nextTick()
    league.value = 'Hardcore'
    await nextTick()
    expect(replace).toHaveBeenLastCalledWith({ query: { league: 'Hardcore' } })
  })
})
