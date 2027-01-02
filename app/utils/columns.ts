/** Spreads groups over columns of about the same length without changing their order; unused columns are left out. */
export function splitColumns<T>(groups: T[], sizeOf: (group: T) => number, count: number): T[][] {
  const total = groups.reduce((sum, group) => sum + sizeOf(group), 0)
  const columns: T[][] = Array.from({ length: count }, () => [])
  let before = 0
  for (const group of groups) {
    const middle = before + sizeOf(group) / 2
    columns[Math.min(count - 1, Math.floor(middle / total * count))]!.push(group)
    before += sizeOf(group)
  }
  return columns.filter(({ length }) => length)
}
