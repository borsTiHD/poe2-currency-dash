import type { AppConfigResponse } from '~~/shared/types/poe'

const DEMO_STORAGE_KEY = 'poe2-dashboard:demo-mode'

export function useDemoMode() {
  const demoMode = useState<boolean>('poe2-dashboard:demo-mode', () => false)
  const demoAvailable = useState<boolean>('poe2-dashboard:demo-available', () => false)
  const initialized = useState<boolean>('poe2-dashboard:demo-initialized', () => false)

  if (import.meta.client) {
    watch(demoMode, (value) => {
      if (!demoAvailable.value) return
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, value ? '1' : '0')
      } catch {
        // ignore storage errors
      }
    })
  }

  if (import.meta.client && !initialized.value) {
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

  return { demoMode, demoAvailable }
}
