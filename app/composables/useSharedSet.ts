import { isSharedSetHash, readSharedSet, type SharedSetProblem } from '~/utils/gearShare'
import { readGivenSets, type GearSet } from '~/utils/gearStore'
import { EXAMPLE_HASH } from '~/utils/hashData'

/** Set of a link while the page reads it, shows it or cannot use it. */
export type SharedSetLink = {
  /** The set that comes with the app. */
  isExample?: boolean
} & (
  { state: 'reading' }
  | { state: 'problem', problem: SharedSetProblem | 'notLoaded' }
  /** `skipped` = entries that could not be read. */
  | { state: 'open', set: GearSet, skipped: number }
)

/** Only loaded by those who want to see it; `null` when that fails. */
async function loadExample() {
  try {
    const { default: file } = await import('~~/shared/data/exampleGearSet.json')
    const { sets: [set], skipped } = readGivenSets([file])
    return set ? { set, skipped } : null
  } catch {
    return null
  }
}

/** Somebody else's set from the address (`#set=...`), or the example (`#example`). It only lives there and is never stored. */
export function useSharedSet() {
  const route = useRoute()
  const router = useRouter()
  /** `null` while the address has no set: then the page shows the own ones. */
  const link = shallowRef<SharedSetLink | null>(null)

  async function open(hash: string) {
    if (hash === EXAMPLE_HASH) {
      link.value = { state: 'reading', isExample: true }
      const example = await loadExample()
      if (route.hash === hash) link.value = { isExample: true, ...(example ? { state: 'open', ...example } : { state: 'problem', problem: 'notLoaded' }) }
      return
    }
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

  const openExample = () => router.push({ path: route.path, query: route.query, hash: EXAMPLE_HASH })

  /** Whole address of a set for others. */
  const addressOf = (hash: string) => new URL(router.resolve({ path: route.path, hash }).href, window.location.origin).href

  return { link, close, openExample, addressOf }
}
