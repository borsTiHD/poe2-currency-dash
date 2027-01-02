<script setup lang="ts">
import { useGearStatTexts } from '~/composables/useGearStatTexts'
import type { GearStat, ReadGear } from '~/utils/gearStats'

/** Search in the gear with its result: how many items fit and what they give together. */
const props = defineProps<{
  /** `null` while nobody searches. */
  results: { count: number, stats: GearStat[], elsewhere: ReadGear[], benched: number } | null
  /** The list of modifiers is still loading. */
  loading: boolean
}>()
defineEmits<{ open: [source: ReadGear] }>()
const query = defineModel<string>('query', { required: true })

const { t } = useI18n()
const { sourceName } = useGearStatTexts()
const MAX_STATS = 5
const showsAll = ref(false)
watch(query, () => {
  showsAll.value = false
})
const shownStats = computed(() => showsAll.value ? props.results?.stats ?? [] : props.results?.stats.slice(0, MAX_STATS) ?? [])
const hiddenStats = computed(() => (props.results?.stats.length ?? 0) - shownStats.value.length)
const summary = computed(() => {
  if (!props.results) return props.loading && query.value.trim() ? t('common.loading') : ''
  const { count, stats, elsewhere, benched } = props.results
  if (!count && !elsewhere.length && !benched) return t('armoury.finder.nothing')
  return [t('armoury.finder.count', { count }, count), count && !stats.length ? t('armoury.finder.noSum') : '', benched ? t('armoury.finder.benched', { count: benched }, benched) : ''].filter(Boolean).join(' ')
})
</script>

<template>
  <div
    role="search"
    :aria-label="t('armoury.finder.label')"
    class="space-y-2"
  >
    <UInput
      v-model="query"
      icon="i-lucide-search"
      class="w-full"
      autocomplete="off"
      :maxlength="80"
      :placeholder="t('armoury.finder.placeholder')"
      :aria-label="t('armoury.finder.label')"
      @keydown.esc="query = ''"
    >
      <template
        v-if="query"
        #trailing
      >
        <UButton
          color="neutral"
          variant="link"
          size="sm"
          icon="i-lucide-x"
          :aria-label="t('armoury.finder.clear')"
          @click="query = ''"
        />
      </template>
    </UInput>
    <p
      role="status"
      class="text-sm"
      :class="summary ? '' : 'sr-only'"
    >
      {{ summary }}
    </p>
    <template v-if="results">
      <ArmouryStatList
        v-if="shownStats.length"
        :stats="shownStats"
        @open="$emit('open', $event)"
      />
      <UButton
        v-if="hiddenStats"
        color="neutral"
        variant="link"
        size="xs"
        class="px-0"
        @click="showsAll = true"
      >
        {{ t('armoury.finder.more', { count: hiddenStats }, hiddenStats) }}
      </UButton>
      <div
        v-if="results.elsewhere.length"
        class="text-xs leading-5"
      >
        <p class="text-muted">
          {{ t('armoury.finder.elsewhere') }}
        </p>
        <ul>
          <li
            v-for="source in results.elsewhere"
            :key="source.id"
          >
            <button
              type="button"
              class="cursor-pointer text-left break-words underline decoration-dotted underline-offset-2 hover:text-primary"
              @click="$emit('open', source)"
            >
              {{ sourceName(source) }}
            </button>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
