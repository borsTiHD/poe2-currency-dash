/** Brings an element into view, without movement for people who do not want it. */
export function scrollToElement(element: Element | null | undefined, block: ScrollLogicalPosition = 'nearest') {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element?.scrollIntoView({ block, behavior: still ? 'auto' : 'smooth' })
}
