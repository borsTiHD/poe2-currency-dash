<script setup lang="ts">
import { itemIconUrl } from '~/utils/itemIcon'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** Address of the icon as in the data; never use it in an `<img>` directly, poe.ninja refuses its pictures there. */
  src?: string | null
  alt?: string
  /** Neutral icon when there is no picture; off for decorations. */
  fallback?: boolean
}>(), { src: undefined, alt: '', fallback: true })

const url = computed(() => itemIconUrl(props.src))
const failed = ref(false)
watch(url, () => {
  failed.value = false
})
</script>

<template>
  <img
    v-if="url && !failed"
    v-bind="$attrs"
    :src="url"
    :alt="alt"
    @error="failed = true"
  >
  <span
    v-else-if="fallback"
    class="inline-flex items-center justify-center text-dimmed"
    :class="$attrs.class"
    :role="alt ? 'img' : undefined"
    :aria-label="alt || undefined"
    :aria-hidden="alt ? undefined : 'true'"
    :title="alt || undefined"
  >
    <UIcon
      name="i-lucide-package"
      class="size-3/4"
    />
  </span>
</template>
