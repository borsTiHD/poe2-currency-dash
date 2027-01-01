import { activeGearSet, parseArmoury, revertChange, serializeArmoury, type ArmouryStore } from '~/utils/gearStore'

const ARMOURY_STORAGE_KEY = 'poe2-dashboard:armoury:v1'

export interface ArmouryChange {
  /** `false` when other items are in the same places by now, so there was nothing to undo. */
  undo: () => boolean
}

/** Gear of the visitor's characters (localStorage, synced across tabs). Items never leave the browser. */
export function useArmoury() {
  const { state: store, loaded, set } = usePersistedState<ArmouryStore>(ARMOURY_STORAGE_KEY, {
    parse: parseArmoury,
    serialize: serializeArmoury
  })
  /** The browser did not store the last change, so it is lost when the page is closed. */
  const unsaved = useState<boolean>(`${ARMOURY_STORAGE_KEY}:unsaved`, () => false)

  function write(next: ArmouryStore) {
    unsaved.value = !set(next)
  }

  function change(edit: (store: ArmouryStore) => ArmouryStore): ArmouryChange {
    const before = store.value
    const after = edit(before)
    write(after)
    return {
      undo() {
        const next = revertChange(store.value, before, after)
        if (serializeArmoury(next) === serializeArmoury(store.value)) return false
        write(next)
        return true
      }
    }
  }

  return { store, loaded, unsaved: readonly(unsaved), gearSet: computed(() => activeGearSet(store.value)), change }
}
