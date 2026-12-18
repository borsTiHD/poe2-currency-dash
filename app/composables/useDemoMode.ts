import type { AppConfigResponse } from '~~/shared/types/poe'
import { createDemoSeed } from '~~/shared/utils/demoHistory'
import demoFixtureIndex from '~/demo/fixture/index.json'

const DEMO_STORAGE_KEY = 'poe2-dashboard:demo-mode'
const DEMO_SEED_STORAGE_KEY = 'poe2-dashboard:demo-seed'

export function useDemoBuild(): boolean {
  return Boolean(useRuntimeConfig().public.demoBuild)
}

/** Fixture metadata for demo-build texts (market snapshot date and source league). */
export function useDemoFixtureInfo() {
  const { locale } = useI18n()
  return {
    date: computed(() => new Date(demoFixtureIndex.generatedAt).toLocaleDateString(locale.value)),
    league: demoFixtureIndex.sourceLeague
  }
}

function readSessionSeed(): number {
  try {
    const stored = Number(sessionStorage.getItem(DEMO_SEED_STORAGE_KEY))
    if (Number.isInteger(stored) && stored > 0) return stored
    const seed = createDemoSeed() || 1
    sessionStorage.setItem(DEMO_SEED_STORAGE_KEY, String(seed))
    return seed
  } catch {
    return createDemoSeed() || 1
  }
}

export function useDemoMode() {
  const demoBuild = useDemoBuild()
  const demoMode = useState<boolean>('poe2-dashboard:demo-mode', () => demoBuild)
  const demoAvailable = useState<boolean>('poe2-dashboard:demo-available', () => false)
  const demoSeed = useState<number>('poe2-dashboard:demo-seed', () => 0)
  const initialized = useState<boolean>('poe2-dashboard:demo-initialized', () => false)

  if (import.meta.client && !demoSeed.value) {
    demoSeed.value = demoBuild ? createDemoSeed() || 1 : readSessionSeed()
  }

  if (import.meta.client && !demoBuild) {
    watch(demoMode, (value) => {
      if (!demoAvailable.value) return
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, value ? '1' : '0')
      } catch {
        // ignore storage errors
      }
    })
  }

  if (import.meta.client && !demoBuild && !initialized.value) {
    initialized.value = true
    onMounted(async () => {
      try {
        const config = await $fetch<AppConfigResponse>('/api/config')
        demoAvailable.value = Boolean(config.demoEnabled)
      } catch {
        demoAvailable.value = false
      }
      if (!demoAvailable.value) {
        demoMode.value = false
        try {
          localStorage.removeItem(DEMO_STORAGE_KEY)
        } catch {
          // ignore storage errors
        }
        return
      }
      try {
        demoMode.value = localStorage.getItem(DEMO_STORAGE_KEY) === '1'
      } catch {
        demoMode.value = false
      }
    })
  }

  return { demoMode, demoAvailable, demoSeed, demoBuild }
}
