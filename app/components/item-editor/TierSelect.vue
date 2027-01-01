<script setup lang="ts">
import type { ModLadder, ModTier } from '~~/shared/utils/modTiers'
import { tierRange } from '~/utils/modTiers'

/** Tiers of a mod to choose from, each with its range and the item level it needs. */
const props = defineProps<{
  ladders: ModLadder[]
  /** Whether a tier is the chosen one; `number` = 1 for the best. */
  isChosen: (tier: ModTier, number: number) => boolean
  /** Tier of the mod on the item. */
  own?: number
  /** Name of the mod. */
  name: string
  /** A tier means "at least this one". */
  minimum?: boolean
}>()
const emit = defineEmits<{ choose: [tier: ModTier] }>()
const { t, locale } = useI18n()

interface TierOption { label: string, type?: 'label', value?: string, description?: string, number?: number, tier?: ModTier }
const options = computed<TierOption[][]>(() => props.ladders.map(({ affix, tiers }, ladder) => [
  { type: 'label', label: t(`itemEditor.tiers.${props.minimum ? affix : `${affix}Name`}`) },
  ...tiers.map((tier, at) => ({
    value: `${ladder}.${at}`,
    label: t('itemEditor.tiers.option', { tier: at + 1, range: tierRange(tier, locale.value) }),
    description: [t('itemEditor.tiers.level', { level: tier[0] }), at + 1 === props.own ? t('itemEditor.tiers.own') : ''].filter(Boolean).join(' · '),
    number: at + 1,
    tier
  }))
]))
const chosen = computed(() => options.value.flat().find(({ tier, number }) => tier && number && props.isChosen(tier, number)))

function choose(value: string | undefined) {
  const tier = options.value.flat().find(option => option.value === value)?.tier
  if (tier) emit('choose', tier)
}
</script>

<template>
  <USelect
    :model-value="chosen?.value"
    :items="options"
    value-key="value"
    label-key="label"
    size="xs"
    variant="ghost"
    :aria-label="t('itemEditor.tiers.for', { name })"
    :ui="{ content: 'min-w-56' }"
    @update:model-value="choose($event)"
  >
    {{ !chosen ? t('itemEditor.tiers.choose') : minimum ? t('itemEditor.tiers.chosen', { tier: chosen.number }) : `T${chosen.number}` }}
  </USelect>
</template>
