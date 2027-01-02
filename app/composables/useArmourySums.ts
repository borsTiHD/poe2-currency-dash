import { useGearStatTexts } from '~/composables/useGearStatTexts'
import { useTradeStats } from '~/composables/useTradeStats'
import { buildRequirements, missingToPutOn, unusableInSets, type NeedShortage } from '~/utils/gearAttributes'
import { findGearStats, findInGear, gearQueryWords } from '~/utils/gearSearch'
import { buildGearStats, countedGear, hasHandsConflict, readEntry, readGearSet, usedWeaponSets, type ReadGear } from '~/utils/gearStats'
import { allEntries, placedEntries, type GearSet } from '~/utils/gearStore'

/** Everything about the gear as a whole: sums, weapon sets, requirements and the search in it. */
export function useArmourySums(gearSet: () => GearSet) {
  const { labelName } = useGearStatTexts()
  const { data: list, failed, load } = useTradeStats()
  const isEmpty = computed(() => !placedEntries(gearSet()).length)
  /** The bench is part of the search, but of nothing else here. */
  const isSearchable = computed(() => allEntries(gearSet()).length > 0)
  onMounted(() => watch(isSearchable, searchable => searchable && void load(), { immediate: true }))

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
  const wornGear = computed(() => withWishes.value ? countedGear(sources.value ?? [], gearSet().weaponSet) : counted.value)
  const handsConflict = computed(() => hasHandsConflict(counted.value, gearSet().weaponSet))
  /** Sums of every weapon set with something in it. */
  const weaponSets = computed(() => usedWeaponSets(sources.value ?? [], withWishes.value).map((set) => {
    const gear = countedGear(sources.value ?? [], set, withWishes.value)
    return { set, gear, sums: buildGearStats(gear) }
  }))

  // Level and attributes

  /** Every weapon set on its own, the open one in front. */
  const reportsOf = (gear: ReadGear[], isWished: boolean) => {
    const { weaponSet, character } = gearSet()
    const others = usedWeaponSets(sources.value ?? [], isWished).filter(set => set !== weaponSet)
    return [
      { set: weaponSet, report: buildRequirements(gear, character) },
      ...others.map(set => ({ set, report: buildRequirements(countedGear(sources.value ?? [], set, isWished), character) }))
    ]
  }
  const requirements = computed(() => reportsOf(counted.value, withWishes.value))
  /** Everything that is part of the sums and cannot be used. */
  const unusable = computed(() => unusableInSets(requirements.value))
  /** For the slots, which show what is worn now: a wish next to an item changes nothing about it. */
  const shownUnusable = computed(() => withWishes.value
    ? [...unusableInSets(reportsOf(wornGear.value, false)), ...unusable.value.filter(({ source }) => source.isWish)]
    : unusable.value)
  const unusableIds = computed(() => new Set(shownUnusable.value.filter(({ onlyWith }) => !onlyWith).map(({ source }) => source.id)))
  const unusableOf = (entryId: string) => shownUnusable.value.filter(({ source }) => source.id === entryId)
  /** What is missing to put a worn item on again once it is taken off. */
  function missingAgain(entryId: string): NeedShortage[] {
    const source = wornGear.value.find(({ id }) => id === entryId)
    return source ? missingToPutOn(wornGear.value, source, gearSet().character) : []
  }

  // Search

  const query = ref('')
  const words = computed(() => gearQueryWords(query.value))
  const hits = computed(() => words.value && sources.value && findInGear(sources.value, words.value, labelName))
  const benched = computed(() => {
    const stats = list.value
    return stats ? gearSet().bench.map(entry => readEntry(entry, stats)) : []
  })
  const benchHits = computed(() => words.value ? findInGear(benched.value, words.value, labelName) : [])
  /** Ids of everything that fits, also on the bench; `null` while nobody searches. */
  const found = computed(() => hits.value && new Set([...hits.value, ...benchHits.value].map(({ source }) => source.id)))
  const results = computed(() => {
    if (!hits.value || !words.value || !sums.value) return null
    const ids = new Set(counted.value.map(({ id }) => id))
    const isCounted = (source: ReadGear) => ids.has(source.id)
    return {
      count: hits.value.filter(({ source }) => isCounted(source)).length,
      stats: findGearStats(sums.value.stats, words.value, labelName),
      /** In other weapon sets, in wishes, or items whose wish counts instead. */
      elsewhere: hits.value.filter(({ source }) => !isCounted(source)).map(({ source }) => source),
      benched: benchHits.value.length
    }
  })

  return { isEmpty, isSearchable, failed, load, hasWishes, withWishes, counted, sums, wornGear, handsConflict, weaponSets, requirements, unusable, unusableIds, unusableOf, missingAgain, query, words, found, results }
}
