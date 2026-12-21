/** Content width of an element in px, 0 while it is not mounted (also for elements behind `v-if`). */
export function useElementWidth(element: Readonly<Ref<HTMLElement | null>>): Ref<number> {
  const width = ref(0)
  let observer: ResizeObserver | null = null

  watch(element, (value) => {
    observer?.disconnect()
    observer = null
    if (!value) return
    width.value = value.clientWidth
    observer = new ResizeObserver(() => {
      width.value = value.clientWidth
    })
    observer.observe(value)
  }, { flush: 'post', immediate: true })
  onBeforeUnmount(() => observer?.disconnect())

  return width
}
