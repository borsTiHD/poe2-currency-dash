import type { EditorTerm } from '~/utils/itemEditor'

/** Names and explanations of the item editor's groups and kinds of mods. */
export function useEditorGlossary() {
  const { t } = useI18n()

  function explain(term: EditorTerm): { id: EditorTerm, name: string, text: string } {
    return {
      id: term,
      name: term === 'local' || term === 'tier' ? t(`itemEditor.glossary.${term}Name`) : t(`itemEditor.${term}`),
      text: t(`itemEditor.glossary.${term}`)
    }
  }

  return { explain }
}
