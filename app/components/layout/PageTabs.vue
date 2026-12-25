<script setup lang="ts" generic="T extends string">
export interface PageTab<Id extends string> {
  id: Id
  label: string
  icon: string
  /** Sign behind the label, e.g. for a problem in this tab. */
  hint?: { icon: string, class: string, label: string }
}

const props = defineProps<{
  tabs: PageTab<T>[]
  /** Name of the tab list for screen readers. */
  label: string
  /** The page renders its panel as `<prefix>-panel-<id>`, labelled by `<prefix>-tab-<id>`. */
  idPrefix: string
}>()

const active = defineModel<T>({ required: true })
const buttons = ref<HTMLButtonElement[]>([])

function focusTab(index: number) {
  const count = props.tabs.length
  const next = (index + count) % count
  active.value = props.tabs[next]!.id
  void nextTick(() => buttons.value[next]?.focus())
}

function onKeydown(event: KeyboardEvent, index: number) {
  if (event.key === 'ArrowRight') focusTab(index + 1)
  else if (event.key === 'ArrowLeft') focusTab(index - 1)
  else if (event.key === 'Home') focusTab(0)
  else if (event.key === 'End') focusTab(props.tabs.length - 1)
  else return
  event.preventDefault()
}
</script>

<template>
  <div
    role="tablist"
    :aria-label="label"
    class="-mx-2.5 flex h-11 items-stretch gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none]"
  >
    <button
      v-for="(tab, index) in tabs"
      :id="`${idPrefix}-tab-${tab.id}`"
      :key="tab.id"
      ref="buttons"
      type="button"
      role="tab"
      :aria-selected="active === tab.id"
      :aria-controls="`${idPrefix}-panel-${tab.id}`"
      :tabindex="active === tab.id ? 0 : -1"
      class="relative inline-flex shrink-0 cursor-pointer items-center gap-2 px-2.5 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      :class="active === tab.id ? 'text-highlighted' : 'text-muted hover:text-highlighted'"
      @click="active = tab.id"
      @keydown="onKeydown($event, index)"
    >
      <UIcon
        :name="tab.icon"
        class="size-4"
        :class="active === tab.id ? 'text-primary' : ''"
      />
      <span>{{ tab.label }}</span>
      <UIcon
        v-if="tab.hint"
        :name="tab.hint.icon"
        class="size-3.5"
        :class="tab.hint.class"
        :aria-label="tab.hint.label"
        role="img"
      />
      <span
        v-if="active === tab.id"
        class="absolute inset-x-2.5 bottom-0 h-0.5 bg-primary"
        aria-hidden="true"
      />
    </button>
  </div>
</template>
