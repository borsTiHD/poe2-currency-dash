const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

export function compareText(a: string, b: string): number {
  return collator.compare(a, b)
}

export function compareByLabel(a: { label: string }, b: { label: string }): number {
  return compareText(a.label, b.label)
}
