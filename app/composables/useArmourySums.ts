import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useTradeStats } from '~/composables/useTradeStats'
import { findGearStats, findInGear, gearQueryWords } from '~/utils/gearSearch'
import { buildGearStats, countedGear, hasHandsConflict, readGearSet, usedWeaponSets, type ReadGear } from '~/utils/gearStats'
import { placedEntries, type GearSet } from '~/utils/gearStore'

/** Everything about the gear as a whole: sums, weapon sets, requirements and the search in it. */
export function useArmourySums(gearSet: () => GearSet) {
  const { labelName } = useGearStatTexts()
  const { data: list, failed, load } = useTradeStats()
  const isEmpty = computed(() => !placedEntries(gearSet()).length)
  onMounted(() => watch(isEmpty, empty => !empty && void load(), { immediate: true }))

  /** `null` while the list of modifiers is loading, which pasting never waits for. */
  const sources = computed(() => list.value && readGearSet(gearSet(), list.value))
  const hasWishes = computed(() => Boolean(sources.value?.some(({ isWish }) => isWish)))

  const wantsWishes = ref(false)
  const withWishes = computed({
    get: () => wantsWishes.value && hasWishes.value,
    set: (value: boolean) => {
      wantsWishes.value = value
    }
  })

  const counted = computed(() => countedGear(sources.value ?? [], gearSet().weaponSet, withWishes.value))
  const sums = computed(() => sources.value && buildGearStats(counted.value))
  /** Only what is worn, as the character window of the game counts it. */
  const wornSums = computed(() => withWishes.value && sources.value ? buildGearStats(countedGear(sources.value, gearSet().weaponSet)) : sums.value)
  const handsConflict = computed(() => hasHandsConflict(counted.value, gearSet().weaponSet))
  /** Sums of every weapon set with something in it. */
  const weaponSets = computed(() => usedWeaponSets(sources.value ?? [], withWishes.value).map((set) => {
    const gear = countedGear(sources.value ?? [], set, withWishes.value)
    return { set, gear, sums: buildGearStats(gear) }
  }))

  // Search

  const query = ref('')
  const words = computed(() => gearQueryWords(query.value))
  const hits = computed(() => words.value && sources.value && findInGear(sources.value, words.value, labelName))
  /** Ids of everything that fits, `null` while nobody searches. */
  const found = computed(() => hits.value && new Set(hits.value.map(({ source }) => source.id)))
  const results = computed(() => {
    if (!hits.value || !words.value || !sums.value) return null
    const ids = new Set(counted.value.map(({ id }) => id))
    const isCounted = (source: ReadGear) => ids.has(source.id)
    return {
      count: hits.value.filter(({ source }) => isCounted(source)).length,
      stats: findGearStats(sums.value.stats, words.value, labelName),
      /** In other weapon sets, in wishes, or items whose wish counts instead. */
      elsewhere: hits.value.filter(({ source }) => !isCounted(source)).map(({ source }) => source)
    }
  })

  return { isEmpty, failed, load, hasWishes, withWishes, counted, sums, wornSums, handsConflict, weaponSets, query, words, found, results }
}
