const DEMO_STORAGE_KEY = 'poe2-dashboard:demo-mode'

export function useDemoMode() {
  const demoMode = useState<boolean>('poe2-dashboard:demo-mode', () => false)
  const demoAvailable = import.meta.dev

  if (import.meta.client && import.meta.dev) {
    onMounted(() => {
      try {
        demoMode.value = localStorage.getItem(DEMO_STORAGE_KEY) === '1'
      } catch {
        demoMode.value = false
      }
    })
    watch(demoMode, (value) => {
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, value ? '1' : '0')
      } catch {
        // ignore storage errors
      }
    })
  }

  return { demoMode, demoAvailable }
}
