<script setup lang="ts">
import type { TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'
import type { SharedSetLink } from '~/composables/useSharedSet'
import { MAX_GEAR_SETS, type GearSet } from '~/utils/gearStore'
import { parseItemText } from '~/utils/itemText'
import { isTradeLink } from '~/utils/tradeLinkImport'

/** The armoury while a link with somebody else's set or the example is open. Nothing here reaches the sets of the visitor but `adopt`. */
const props = defineProps<{
  link: SharedSetLink
  leagueOptions: Array<{ label: string, value: string }>
  leaguesLoading: boolean
  targetId: TypicalCurrencyId
  /** No room for another set. */
  full: boolean
}>()
defineEmits<{ adopt: [set: GearSet], close: [] }>()
const league = defineModel<string>('league', { required: true })

const { t } = useI18n()
const toast = useToast()

const title = computed(() => {
  const { link } = props
  if (link.isExample) return t('armoury.example.title')
  return link.state === 'open' && link.set.name ? t('armoury.shared.titleNamed', { name: link.set.name }) : t('armoury.shared.title')
})
const subtitle = computed(() => {
  if (props.link.state === 'problem') return t('armoury.shared.subtitleProblem')
  return t(props.link.isExample ? 'armoury.example.subtitle' : 'armoury.shared.subtitle')
})

// Pasting an item here looks as if it would do something.
useDocumentPaste({
  text: (text) => {
    if (isTradeLink(text) || parseItemText(text).ok) toast.add({ id: 'armoury-shared-paste', title: t(props.link.isExample ? 'armoury.example.pasteBlocked' : 'armoury.shared.pasteBlocked'), color: 'warning', icon: 'i-lucide-triangle-alert' })
  }
})
</script>

<template>
  <div>
    <LayoutPageHeader
      :title="title"
      :subtitle="subtitle"
      fixed-subtitle
      content-class="flex flex-col gap-5 py-6 lg:flex-row lg:items-end lg:justify-between"
    >
      <template
        v-if="link.state !== 'problem'"
        #badge
      >
        <UBadge
          color="primary"
          variant="subtle"
          icon="i-lucide-eye"
        >
          {{ t('armoury.shared.badge') }}
        </UBadge>
      </template>
      <div class="w-full space-y-2 lg:w-auto">
        <div class="flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <FilterLeague
            v-if="link.state === 'open'"
            v-model="league"
            class="w-full sm:w-52"
            :options="leagueOptions"
            :loading="leaguesLoading"
          />
          <UButton
            v-if="link.state === 'open'"
            size="md"
            icon="i-lucide-plus"
            class="justify-center"
            :disabled="full"
            @click="$emit('adopt', link.set)"
          >
            {{ t('armoury.shared.adopt') }}
          </UButton>
          <UButton
            color="neutral"
            variant="outline"
            size="md"
            icon="i-lucide-arrow-left"
            class="justify-center"
            @click="$emit('close')"
          >
            {{ t('armoury.shared.back') }}
          </UButton>
        </div>
        <p
          v-if="full && link.state === 'open'"
          class="text-sm"
        >
          {{ t('armoury.shared.full', { max: MAX_GEAR_SETS }) }}
        </p>
      </div>
    </LayoutPageHeader>

    <UContainer class="space-y-6 py-6 lg:py-8">
      <LayoutPanelLoading
        v-if="link.state === 'reading'"
        :label="t('armoury.readingLink')"
      />
      <UAlert
        v-else-if="link.state === 'problem'"
        color="warning"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        :title="t(`armoury.shared.problems.${link.problem}.title`)"
        :description="t(`armoury.shared.problems.${link.problem}.help`)"
      />
      <template v-else>
        <UAlert
          v-if="link.skipped"
          color="warning"
          variant="subtle"
          icon="i-lucide-triangle-alert"
          :description="t('armoury.import.itemsLeftOut', { count: link.skipped }, link.skipped)"
        />
        <ArmourySharedGear
          :key="link.set.id"
          :set="link.set"
          :league="league"
          :target-id="targetId"
        />
      </template>
    </UContainer>
  </div>
</template>
