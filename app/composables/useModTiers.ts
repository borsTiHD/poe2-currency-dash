import type { ModTierTable } from '~~/shared/utils/modTiers'

/** Only ever filled in the browser, so nothing is shared between requests. */
const data = shallowRef<ModTierTable | null>(null)

/** Tiers of prefixes and suffixes; an addition to the editor, so without them it just does not show any. */
export function useModTiers() {
  async function load(): Promise<void> {
    if (data.value) return
    try {
      const { default: file } = await import('~~/shared/data/modTiers.json')
      data.value ??= file as unknown as ModTierTable
    } catch {
      // Tried again the next time an editor is opened.
    }
  }

  return { data, load }
}
