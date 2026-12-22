<script setup lang="ts">
import { copyText } from '~/utils/clipboard'

const props = defineProps<{
  /** Name as the game shows it; this is what gets copied. */
  name: string
  image?: string
  amount: string
}>()

const COPIED_MS = 1500

const { t } = useI18n()
const toast = useToast()
const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  if (!await copyText(props.name)) {
    toast.add({ title: t('arbitrage.copy.failed'), color: 'error', icon: 'i-lucide-circle-alert' })
    return
  }
  copied.value = true
  clearTimeout(timer)
  timer = setTimeout(() => {
    copied.value = false
  }, COPIED_MS)
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button
    type="button"
    class="group inline-flex max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-xs border border-default bg-elevated px-1.5 py-1 text-left transition-colors hover:border-accented hover:bg-accented/60 focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none"
    :title="t('arbitrage.copy.label', { name })"
    :aria-label="`${amount} ${name}: ${t('arbitrage.copy.label', { name })}`"
    @click="copy"
  >
    <img
      v-if="image"
      :src="image"
      alt=""
      class="size-5 shrink-0 object-contain"
    >
    <span class="shrink-0 text-highlighted tabular-nums">{{ amount }}</span>
    <span class="grid min-w-0 text-xs">
      <span
        class="col-start-1 row-start-1 truncate text-muted group-hover:text-default"
        :class="copied ? 'invisible' : ''"
      >{{ name }}</span>
      <span
        v-if="copied"
        class="col-start-1 row-start-1 truncate text-success"
      >{{ t('arbitrage.copy.done') }}</span>
    </span>
    <UIcon
      :name="copied ? 'i-lucide-check' : 'i-lucide-copy'"
      class="size-3.5 shrink-0"
      :class="copied ? 'text-success' : 'text-dimmed group-hover:text-default'"
    />
    <span
      class="sr-only"
      aria-live="polite"
    >{{ copied ? t('arbitrage.copy.done') : '' }}</span>
  </button>
</template>
