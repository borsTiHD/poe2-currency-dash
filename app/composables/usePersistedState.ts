interface PersistedStateOptions<T> {
  /** Reads the stored text; `null` and unusable text give the empty value. */
  parse: (raw: string | null) => T
  serialize: (value: T) => string
}

/**
 * State of this browser that every page shares (localStorage, synced across tabs). Loaded after mounting, so the
 * server render and hydration start with the same empty value.
 */
export function usePersistedState<T>(storageKey: string, { parse, serialize }: PersistedStateOptions<T>) {
  const state = useState<T>(storageKey, () => parse(null)) as Ref<T>
  const loaded = useState<boolean>(`${storageKey}:loaded`, () => false)

  onMounted(() => {
    if (loaded.value) return
    loaded.value = true
    try {
      state.value = parse(localStorage.getItem(storageKey))
    } catch {
      state.value = parse(null)
    }
    window.addEventListener('storage', (event) => {
      if (event.key === storageKey) state.value = parse(event.newValue)
    })
  })

  function set(next: T) {
    state.value = next
    try {
      localStorage.setItem(storageKey, serialize(next))
    } catch {
      // ignore storage errors (private mode/quota)
    }
  }

  return { state, loaded: computed(() => loaded.value), set }
}
