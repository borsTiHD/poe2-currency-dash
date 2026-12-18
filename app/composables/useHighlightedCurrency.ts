export function useHighlightedCurrency() {
  const highlightedId = useState<string | null>('highlighted-currency', () => null)

  function highlight(id: string | null) {
    highlightedId.value = id
  }

  return { highlightedId, highlight }
}
