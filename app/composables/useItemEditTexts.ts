import type { OwnEffect, OwnValueId } from '~/utils/itemTextEdit'

const DAMAGE_OR_OTHER = ['physicalDamage', 'elementalDamage', 'fireDamage', 'coldDamage', 'lightningDamage', 'chaosDamage', 'requirements', 'recovery', 'duration', 'charges'] as const
type OwnName = typeof DAMAGE_OR_OTHER[number]
const hasOwnName = (id: OwnEffect): id is OwnName => (DAMAGE_OR_OTHER as readonly OwnEffect[]).includes(id)

/** Names of what an item says above its mods. */
export function useItemEditTexts() {
  const { t, locale } = useI18n()

  const effectName = (id: OwnEffect) => hasOwnName(id) ? t(`armoury.edit.names.${id}`) : t(`itemEditor.filters.${id}`)
  /** Flasks and charms say it in a whole sentence. */
  const ownValueName = (id: OwnValueId, text?: string) => text ?? effectName(id)
  /** What still has the value from before the change. */
  const outdatedText = (ids: OwnEffect[]) => [
    t('armoury.edit.outdated', { names: new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(ids.map(effectName)) }),
    // Requirements cannot be entered.
    ids.some(id => id !== 'requirements') ? t('armoury.edit.outdatedHelp') : ''
  ].filter(Boolean).join(' ')

  return { ownValueName, outdatedText }
}
