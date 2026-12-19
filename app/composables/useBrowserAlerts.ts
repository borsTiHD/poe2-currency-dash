import type { ExchangeApiResponse } from '~~/shared/types/poe'
import { useExchangeSources } from '~/composables/usePoeApi'
import {
  addBrowserAlert,
  browserAlertSourceKey,
  browserAlertSources,
  parseBrowserAlerts,
  serializeBrowserAlerts,
  type BrowserAlertAddResult,
  type BrowserAlertInput,
  type BrowserAlertRule
} from '~/utils/browserAlerts'

const BROWSER_ALERTS_STORAGE_KEY = 'poe2-dashboard:browser-alerts:v1'

export type NotificationPermissionState = NotificationPermission | 'unsupported'

function persist(rules: BrowserAlertRule[]) {
  try {
    localStorage.setItem(BROWSER_ALERTS_STORAGE_KEY, serializeBrowserAlerts(rules))
  } catch {
    // ignore storage errors (private mode/quota)
  }
}

function readPermission(): NotificationPermissionState {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** Per-browser price alerts (localStorage, synced across tabs); evaluated by `BrowserAlertsWatcher`. */
export function useBrowserAlerts() {
  const rules = useState<BrowserAlertRule[]>('poe2-dashboard:browser-alerts', () => [])
  const loaded = useState<boolean>('poe2-dashboard:browser-alerts-loaded', () => false)
  const permission = useState<NotificationPermissionState>('poe2-dashboard:notification-permission', () => 'default')

  if (import.meta.client) {
    onMounted(() => {
      permission.value = readPermission()
      if (loaded.value) return
      loaded.value = true
      try {
        rules.value = parseBrowserAlerts(localStorage.getItem(BROWSER_ALERTS_STORAGE_KEY))
      } catch {
        rules.value = []
      }
      window.addEventListener('storage', (event) => {
        if (event.key === BROWSER_ALERTS_STORAGE_KEY) rules.value = parseBrowserAlerts(event.newValue)
      })
    })
  }

  function set(next: BrowserAlertRule[]) {
    rules.value = next
    if (import.meta.client) persist(next)
  }

  function add(input: BrowserAlertInput, currentRate: number | null): BrowserAlertAddResult {
    const { rules: next, result } = addBrowserAlert(rules.value, input, { id: newId(), now: Date.now(), currentRate })
    if (result === 'added') set(next)
    return result
  }

  function remove(id: string) {
    set(rules.value.filter(rule => rule.id !== id))
  }

  function clear() {
    set([])
  }

  async function requestPermission(): Promise<NotificationPermissionState> {
    if (typeof Notification === 'undefined') {
      permission.value = 'unsupported'
      return permission.value
    }
    try {
      permission.value = await Notification.requestPermission()
    } catch {
      permission.value = readPermission()
    }
    return permission.value
  }

  return {
    rules: computed(() => rules.value),
    loaded: computed(() => loaded.value),
    permission: computed(() => permission.value),
    set,
    add,
    remove,
    clear,
    requestPermission
  }
}

/** Exchange data for every alert source (shared TanStack cache); only the watcher passes a refetch interval. */
export function useBrowserAlertExchanges(rules: Ref<BrowserAlertRule[]>, refetchIntervalMs?: Ref<number | false>) {
  const sources = computed(() => browserAlertSources(rules.value))
  const results = useExchangeSources(sources, refetchIntervalMs)
  const exchanges = computed(() => {
    const map = new Map<string, ExchangeApiResponse>()
    sources.value.forEach((source, index) => {
      const data = results.value[index]?.data as ExchangeApiResponse | undefined
      if (data && data.league === source.league && data.type === source.type) map.set(browserAlertSourceKey(source), data)
    })
    return map
  })
  return { sources, exchanges }
}
