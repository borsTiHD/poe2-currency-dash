<script setup lang="ts">
const props = defineProps<{
  /** Address of the picture; without one, or when it does not load, there is a neutral icon. */
  src?: string
  /** GGG Trade category, decides the neutral icon. */
  category: string
}>()

const failed = ref(false)
watch(() => props.src, () => {
  failed.value = false
})

const ICONS: Record<string, string> = { weapon: 'i-lucide-sword', armour: 'i-lucide-shield', accessory: 'i-lucide-gem', jewel: 'i-lucide-gem', flask: 'i-lucide-flask-round' }
const icon = computed(() => ICONS[props.category.split('.')[0]!] ?? 'i-lucide-package')
</script>

<template>
  <img
    v-if="src && !failed"
    :src="src"
    alt=""
    class="size-full object-contain"
    @error="failed = true"
  >
  <UIcon
    v-else
    :name="icon"
    class="size-1/2 text-item-label"
  />
</template>
