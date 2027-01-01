import type { GearSelection } from '~/composables/useGearView'
import { JEWELS } from '~/utils/gearSlots'
import type { ReadGear } from '~/utils/gearStats'
import { scrollToElement } from '~/utils/scroll'

/** Brings what is open into view: the element with `ref="details"`, where the wish has `data-wish`. */
export function useGearDetails(pick: (next: GearSelection) => void, isShown: () => boolean) {
  const details = useTemplateRef<HTMLElement>('details')

  /** On small screens the item opens far below the gear, where nobody would see it. */
  async function showPicked(next: GearSelection) {
    pick(next)
    await nextTick()
    if (isShown() && details.value && details.value.getBoundingClientRect().top > window.innerHeight * 0.75) scrollToElement(details.value, 'start')
  }

  /** The wish of a slot is below its item, often out of sight. */
  function showWish() {
    const panel = details.value?.querySelector<HTMLElement>('[data-wish]')
    panel?.focus({ preventScroll: true })
    scrollToElement(panel, 'start')
  }

  /** Opens an item or wish from the sums, which can be far away from it. */
  async function openSource({ id, place, isWish }: ReadGear) {
    pick(place === JEWELS ? { jewel: id } : { place })
    await nextTick()
    if (isWish && place !== JEWELS) showWish()
    else scrollToElement(details.value, 'start')
  }

  return { details, showPicked, showWish, openSource }
}
