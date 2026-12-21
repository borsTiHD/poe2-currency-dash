/**
 * Formats timestamps in the visitor's time zone without hydration mismatches. The server does not know that
 * time zone (Docker usually runs in UTC), so both sides render UTC first and switch to local time after mounting.
 */
export function useLocalDateTime() {
  const { locale } = useI18n()
  const hydrated = ref(import.meta.client && !useNuxtApp().isHydrating)
  onMounted(() => {
    hydrated.value = true
  })

  const zone = () => hydrated.value ? {} : { timeZone: 'UTC' }

  return {
    formatDateTime: (ts: number, options?: Intl.DateTimeFormatOptions) =>
      new Date(ts).toLocaleString(locale.value, { ...options, ...zone() }),
    formatTime: (ts: number, options?: Intl.DateTimeFormatOptions) =>
      new Date(ts).toLocaleTimeString(locale.value, { ...options, ...zone() })
  }
}
