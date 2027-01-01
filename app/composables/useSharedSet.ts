import { isSharedSetHash, readSharedSet, type SharedSetProblem } from '~/utils/gearShare'
import type { GearSet } from '~/utils/gearStore'

/** Set of a link while the page reads it, shows it or cannot use it. */
export type SharedSetLink
  = { state: 'reading' }
    | { state: 'problem', problem: SharedSetProblem }
    /** `skipped` = entries that could not be read. */
    | { state: 'open', set: GearSet, skipped: number }

/** Somebody else's set from the address (`#set=...`). It only lives there and is never stored. */
export function useSharedSet() {
  const route = useRoute()
  const router = useRouter()
  /** `null` while the address has no set: then the page shows the own ones. */
  const link = shallowRef<SharedSetLink | null>(null)

  async function open(hash: string) {
    if (!isSharedSetHash(hash)) {
      link.value = null
      return
    }
    link.value = { state: 'reading' }
    const found = await readSharedSet(hash)
    // Another link was opened meanwhile, or none any more.
    if (route.hash !== hash) return
    link.value = found.ok ? { state: 'open', set: found.set, skipped: found.skipped } : { state: 'problem', problem: found.problem }
  }
  // The part behind `#` never reaches the server, so this only happens in the browser.
  onMounted(() => {
    void open(route.hash)
    watch(() => route.hash, open)
  })

  /** Back to the own sets; the browser still finds the link one step back. */
  const close = () => router.push({ path: route.path, query: route.query })

  /** Whole address of a set for others. */
  const addressOf = (hash: string) => new URL(router.resolve({ path: route.path, hash }).href, window.location.origin).href

  return { link, close, addressOf }
}
