import type { TradeLinkLeftOut } from '~/utils/tradeLinkImport'

/** One line per kind of condition that a GGG Trade link asks for and the editor cannot. */
export function useLeftOutTexts() {
  const { t } = useI18n()
  return ({ skipped, unselectedGroups }: TradeLinkLeftOut): string[] => [
    ...(unselectedGroups ? [t('itemEditor.tradeLink.unselectedGroups')] : []),
    ...skipped.map(({ part, names }) => `${t(`itemEditor.tradeLink.parts.${part}`)}: ${names.join(' · ')}`)
  ]
}
