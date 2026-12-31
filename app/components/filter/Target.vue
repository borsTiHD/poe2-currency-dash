<script setup lang="ts">
import type { TypicalCurrencyId } from '~~/shared/utils/typicalCurrencies'

/** Target currency on pages that only offer the typical currencies. */
const targetId = defineModel<TypicalCurrencyId>({ required: true })

const { t } = useI18n()
const { targetName, targetImage, targetOptions } = useTypicalTargetOptions(targetId)
</script>

<template>
  <FilterField :label="t('filters.valueShownIn')">
    <USelectMenu
      v-model="targetId"
      :items="targetOptions"
      value-key="value"
      label-key="label"
      :avatar="{ src: targetImage, alt: targetName }"
      :search-input="false"
      class="w-full"
    />
  </FilterField>
</template>
