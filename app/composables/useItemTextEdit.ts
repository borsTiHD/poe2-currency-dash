import { useModTiers } from '~/composables/useModTiers'
import { useTradeStats } from '~/composables/useTradeStats'
import { withItemText, type ItemSource } from '~/utils/gearStore'
import { createId } from '~/utils/id'
import {
  addableStats,
  editItemText,
  emptyEdit,
  isComplete,
  missingValue,
  newAddedMod,
  outdatedValues,
  readEditableItem,
  type AddedMod,
  type EditableValue
} from '~/utils/itemTextEdit'
import type { TradeStat } from '~/utils/tradeStatMatch'

/** Changes of an item that are not saved yet. Nothing of it leaves the composable but the new text. */
export function useItemTextEdit(source: () => ItemSource) {
  const { data: stats, failed, load } = useTradeStats()
  const { data: tiers, load: loadTiers } = useModTiers()

  /** Text the changes belong to, also when the item changes meanwhile. */
  const before = ref(source().text)
  const edit = ref(emptyEdit())
  function discard() {
    edit.value = emptyEdit()
  }
  function start() {
    before.value = source().text
    discard()
    retry()
  }
  function retry() {
    void load()
    void loadTiers()
  }

  const item = computed(() => stats.value ? readEditableItem(before.value, stats.value.index) : null)
  const result = computed(() => item.value && editItemText(item.value, edit.value))
  /** As it will be stored. */
  const text = computed(() => result.value?.ok ? withItemText({ ...source(), text: before.value }, result.value.text).text : before.value)
  const changed = computed(() => text.value !== before.value || result.value?.ok === false)
  const problem = computed(() => result.value?.ok === false ? result.value.problem : edit.value.added.every(isComplete) ? null : 'incomplete')
  const outdated = computed(() => outdatedValues(source().original ?? before.value, text.value))

  /** Values of the item itself, and those it gets by its new mods. */
  const values = computed<Array<EditableValue & { isMissing?: boolean }>>(() => {
    const own = item.value?.values.filter(({ numbers }) => numbers.length) ?? []
    const entered = Object.keys(edit.value.values).map(key => key.split('.')[0]!)
    const missing = [...new Set([...outdated.value, ...entered])].flatMap((id) => {
      const value = own.some(other => other.id === id) ? undefined : missingValue(id)
      return value ? [{ ...value, isMissing: true }] : []
    })
    return [...own, ...missing]
  })

  /** Uniques have no tiers. */
  const tierClass = computed(() => item.value && item.value.item.rarity !== 'unique' ? item.value.item.itemClass : undefined)
  const offered = computed(() => addableStats(stats.value?.stats ?? [], item.value?.item.itemClass ?? '', tiers.value))

  function setValue(key: string, value: number | undefined) {
    const { [key]: _, ...rest } = edit.value.values
    edit.value = { ...edit.value, values: value === undefined ? rest : { ...rest, [key]: value } }
  }
  const remove = (key: string) => {
    edit.value = { ...edit.value, removed: [...edit.value.removed, key] }
  }
  const restore = (key: string) => {
    edit.value = { ...edit.value, removed: edit.value.removed.filter(other => other !== key) }
  }
  const setAdded = (added: AddedMod[]) => {
    edit.value = { ...edit.value, added }
  }
  const add = (stat: TradeStat) => setAdded([...edit.value.added, newAddedMod(stat, createId(), tierClass.value, tiers.value)])
  const replaceAdded = (mod: AddedMod) => setAdded(edit.value.added.map(other => other.key === mod.key ? mod : other))
  const removeAdded = (key: string) => setAdded(edit.value.added.filter(other => other.key !== key))

  return {
    before, item, edit, text, changed, problem, outdated, values, offered, tiers, tierClass, failed,
    start, retry, setValue, remove, restore, add, replaceAdded, removeAdded, discard
  }
}
