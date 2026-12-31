<script setup lang="ts">
defineProps<{
  colspan: number
  loading?: boolean
  loadingText: string
  emptyTitle: string
  emptyDescription: string
}>()
</script>

<template>
  <tr>
    <td
      v-if="loading"
      :colspan="colspan"
      class="px-4 py-14 text-center text-sm text-muted sm:px-5"
    >
      <span class="inline-flex items-center gap-2">
        <UIcon
          name="i-lucide-loader-circle"
          class="size-4 animate-spin text-primary"
        />
        {{ loadingText }}
      </span>
    </td>
    <td
      v-else
      :colspan="colspan"
      class="px-4 py-14 text-center sm:px-5"
    >
      <div class="mx-auto max-w-sm space-y-1">
        <p class="text-sm font-medium text-highlighted">
          {{ emptyTitle }}
        </p>
        <p class="text-xs text-muted">
          {{ emptyDescription }}
        </p>
      </div>
    </td>
  </tr>
</template>
